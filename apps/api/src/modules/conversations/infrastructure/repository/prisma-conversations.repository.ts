import { injectable } from "tsyringe";
import {
  type AgentRefDTO,
  type UserAvatarRef,
  type DeviceType,
  type MediaStatus,
  type MessageDeletedScope,
  type MessageStatus,
  type StoredContent,
  type StoredMessageType,
} from "@pingo/shared-types";
import { appendDeviceEvent } from "@core/database/append-device-event";
import {
  CHAT_CHANNEL,
  CHAT_PERSON,
  personOf,
} from "@core/database/chat-person";
import { prisma } from "@core/database/prisma/prisma-client";
import {
  carrierStatus,
  NOT_A_CARRIER,
  notACarrier,
  REACTION_CARRIER_TYPE,
  shownType,
} from "@core/database/reaction-carrier";
import { reactionEmojiOf } from "@core/database/save-message-reaction";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { Prisma } from "@generated/prisma/client";
import type { message as PrismaMessage } from "@generated/prisma/client";
import type { AssigneeTarget } from "@modules/ai-actions/domain/value-object/actor";
import {
  Chat,
  type ChatAssignee,
} from "@modules/conversations/domain/entity/chat.entity";
import {
  ChatMessage,
  type MessageReaction,
} from "@modules/conversations/domain/entity/chat-message.entity";
import {
  ChatPreview,
  type LastMessageProps,
} from "@modules/conversations/domain/entity/chat-preview.entity";
import type {
  ChatClaim,
  DailyActivity,
  DailyActivityQuery,
  ReportPeriod,
  ResponseTimes,
  ResponseTimeStats,
  UnansweredChats,
  UnansweredFilter,
  IConversationsRepository,
  InboxFilter,
  InboxPage,
  ListChatsFilter,
  ListMessagesFilter,
  SearchMessagesFilter,
  SetAssigneeResult,
} from "@modules/conversations/domain/repository/conversations-repository.interface";
import type { ReadReceiptTarget } from "@modules/conversations/domain/provider/channel.interface";
import { readMessageError } from "@modules/conversations/domain/value-object/message-error";
import { containsPattern, searchFold } from "@shared/util/search-terms";
import { parseJson } from "@shared/util/parse-json";

/** The original message, which only who received it reads, and what a send
 *  sends. They can be large. */
const WITHOUT_RAW = { raw: true, outgoing: true } as const;
/** A chat and who it is with (`chat-person`): never its identity columns. */
const CHAT = {
  id: true,
  jid: true,
  last_message_at: true,
  last_inbound_at: true,
  unread_count: true,
  close_window_at: true,
  // Who answers it, by the chat's own keys: an agent that was deleted too.
  assignee_user: { select: { id: true, name: true, avatar_ref: true } },
  assignee_agent: { select: { id: true, key: true, name: true, color: true } },
  ...CHAT_PERSON,
} as const satisfies Prisma.chatSelect;
/** Only the list with previews reads these. */
const PREVIEW = {
  ...CHAT,
  last_message: true,
  waiting_since: true,
  has_post_messages: true,
} as const satisfies Prisma.chatSelect;
const WITH_JID = {
  chat: { select: { jid: true } },
} as const;

type ChatRow = Prisma.chatGetPayload<{ select: typeof CHAT }>;
type PreviewRow = Prisma.chatGetPayload<{ select: typeof PREVIEW }>;
type MessageRow = Omit<PrismaMessage, keyof typeof WITHOUT_RAW> & {
  chat: { jid: string | null };
};

/** `chat.last_message`, as the trigger `message_sync_chat` writes it. */
interface StoredLastMessage {
  id: string;
  type: "INBOUND" | "OUTBOUND";
  contentType: StoredMessageType;
  senderName: string | null;
  status: MessageStatus | null;
  content: string;
  occurredAt: string;
  errorCode: number | null;
  errorReason: string | null;
  /** Absent in a copy made before messages said for whom they were deleted. */
  deletedScope?: "EVERYONE" | "ME" | null;
}

const assigneeOf = ({
  assignee_user: user,
  assignee_agent: agent,
}: Pick<ChatRow, "assignee_user" | "assignee_agent">): ChatAssignee | null =>
  user
    ? {
        type: "user",
        id: user.id,
        name: user.name,
        // `user_avatar_ref_chk` keeps it in the list.
        avatarRef: user.avatar_ref as UserAvatarRef,
      }
    : agent
      ? { type: "agent", ...agent }
      : null;

const deletedScopeOf = (
  scope: "EVERYONE" | "ME" | null | undefined,
): MessageDeletedScope | null =>
  scope === "EVERYONE" ? "everyone" : scope === "ME" ? "me" : null;

/** Each tab is a literal predicate, so the planner can use its partial index
 *  (`chat_unread_idx`, `chat_waiting_idx`, `chat_groups_idx`, each also
 *  without the deleted chats); a parameter would hide it. */
/** The chats of the notifier of Ações da IA are no conversation of the
 *  account: its device is found by no device read, so only the reads that
 *  span every device of the account need to leave them out. */
const notOfNotifier = (chat: string): Prisma.Sql =>
  Prisma.sql`AND NOT EXISTS (
    SELECT 1 FROM device nd
    WHERE nd.id = ${Prisma.raw(chat)}.device_id AND nd.is_notifier)`;

const TAB_FILTER: Record<InboxFilter["tab"], Prisma.Sql> = {
  all: Prisma.empty,
  unread: Prisma.sql`AND c.unread_count > 0`,
  waiting: Prisma.sql`AND c.waiting_since IS NOT NULL`,
  groups: Prisma.sql`AND c.is_group`,
};

/** Rows read by id come back in no order: this puts them in the given one. */
const PHONE_LIKE = /^[\d\s+().-]+$/;

/** A search the client wrote can be made slow (a common word, a short piece
 *  of a name): it gives up instead of holding a connection. */
const bounded = <T>(
  query: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> =>
  prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SET LOCAL statement_timeout = '4s'`;
    return query(tx);
  });

const inOrderOf = <T extends { id: string }>(ids: string[], rows: T[]): T[] => {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
};

/** Little enough to change in a moment: a long update holds back who writes. */
const RAW_BATCH = 2000;

const reactionKey = (chatId: string, waMessageId: string): string =>
  `${chatId}\u0000${waMessageId}`;

/** The shortest piece of a person's name, e-mail or number that is looked
 *  for: a trigram index needs three characters, and with fewer every contact
 *  of the account matches (measured on 200k contacts: 0.9 s for one letter,
 *  0.55 s for two, 0.12 s for three). A shorter search finds groups only. */
const MIN_PERSON_SEARCH = 3;

/**
 * A search of chats: the person's contact by its name, e-mail or phone, the
 * phones and usernames the channels gave for the person, and a group by its
 * name (a group is nobody's contact). Each piece is read from its own trigram
 * index (`contact_search_idx`, `phone_search_idx`,
 * `messaging_identity_search_idx`, `chat_group_search_idx`), with the same
 * expression and fold. A number typed with its punctuation ("+55 (11) 9888")
 * is also looked for by its digits; a name with a number in it ("Apto 12") is
 * not, or every phone with a 12 would come. People are looked for only from
 * `MIN_PERSON_SEARCH` characters.
 */
function chatSearch(accountId: string, search: string): Prisma.Sql {
  const term = search.trim().replace(/^@/, "");
  const words = containsPattern(term);
  const groups = Prisma.sql`(c.is_group AND search_fold(c.name) LIKE ${words})`;
  if ([...searchFold(term)].length < MIN_PERSON_SEARCH) {
    return Prisma.sql`AND ${groups}`;
  }
  const digits = PHONE_LIKE.test(term) ? term.replace(/\D/g, "") : "";
  const number =
    digits.length >= MIN_PERSON_SEARCH && digits !== term
      ? containsPattern(digits)
      : null;
  return Prisma.sql`AND (
    ${groups}
    OR c.contact_id IN (
      SELECT ct.id FROM contact ct
      WHERE ct.account_id = ${accountId}
        AND contact_search_text(ct.name, ct.email) LIKE ${words}
      UNION ALL
      SELECT ct.id FROM phone p JOIN contact ct ON ct.phone_id = p.id
      WHERE p.account_id = ${accountId}
        AND p.e164 LIKE ${number ?? words}
      UNION ALL
      SELECT i.contact_id FROM messaging_identity i
      WHERE i.account_id = ${accountId}
        AND i.identifier_type IN ('PHONE', 'IG_USERNAME')
        AND (i.external_id LIKE ${words}
          ${number ? Prisma.sql`OR i.external_id LIKE ${number}` : Prisma.empty})))`;
}

/** What a report counts as a message of the conversation: not a reaction or
 *  a delete (carriers), not a system notice, not a comment or a mention of a
 *  post, and not a send that failed. As `core/database/chat-activity.ts`,
 *  except for the failed send, which reached nobody. */
const countsInReports = (alias: string): Prisma.Sql => Prisma.sql`
  ${notACarrier(alias)}
  AND ${Prisma.raw(alias)}.content_type <> 'system'
  AND COALESCE(${Prisma.raw(alias)}.wa_message_id, '') NOT LIKE 'comment:%'
  AND COALESCE(${Prisma.raw(alias)}.wa_message_id, '') NOT LIKE 'mention:%'
  AND (${Prisma.raw(alias)}.type = 'INBOUND'
    OR ${Prisma.raw(alias)}.status IS DISTINCT FROM 'FAILED')`;

/** The devices a report reads, by the account: `message` is read through its
 *  index `(device_id, occurred_at, id)`. */
const reportDevices = (
  accountId: string,
  deviceId: string | undefined,
): Prisma.Sql =>
  deviceId
    ? Prisma.sql`(SELECT id FROM device WHERE account_id = ${accountId} AND id = ${deviceId})`
    : Prisma.sql`(SELECT id FROM device WHERE account_id = ${accountId})`;

interface ResponseTimeRow {
  device_id: string | null;
  is_total: boolean;
  answered: number;
  waiting: number;
  average: number | null;
  median: number | null;
}

const statsOf = (row: ResponseTimeRow | undefined): ResponseTimeStats => ({
  answered: row?.answered ?? 0,
  waiting: row?.waiting ?? 0,
  averageSeconds: row?.average ?? null,
  medianSeconds: row?.median ?? null,
});

@injectable()
export class PrismaConversationsRepository implements IConversationsRepository {
  private toChat(row: ChatRow): Chat {
    const person = personOf(row);
    return new Chat({
      id: row.id,
      type: row.type,
      deviceId: row.device_id,
      jid: row.jid,
      contactId: person.contactId,
      phone: person.phone,
      name: person.name,
      username: person.username,
      igsid: person.igsid,
      isGroup: row.is_group,
      lastMessageAt: row.last_message_at,
      lastInboundAt: row.last_inbound_at,
      unreadCount: row.unread_count,
      windowClosesAt: row.close_window_at,
      assignee: assigneeOf(row),
    });
  }

  private toLastMessage(row: PreviewRow): LastMessageProps | null {
    const last = row.last_message as StoredLastMessage | null;
    return (
      last && {
        id: last.id,
        senderName: last.senderName,
        fromMe: last.type === "OUTBOUND",
        status: last.status,
        type: last.contentType,
        content: parseJson<StoredContent>(last.content),
        sentAt: new Date(last.occurredAt),
        errorReason: last.errorReason,
        deletedScope: deletedScopeOf(last.deletedScope),
      }
    );
  }

  private toMessage(
    row: MessageRow,
    reactions: Map<string, MessageReaction[]>,
    agents: Map<string, AgentRefDTO>,
  ): ChatMessage {
    return new ChatMessage({
      id: row.id,
      deviceId: row.device_id,
      chatId: row.chat_id,
      chatJid: row.chat.jid,
      waMessageId: row.wa_message_id,
      senderName: row.sender_name,
      fromMe: row.type === "OUTBOUND",
      // The CHECK of the table refuses the one that is missing here.
      status: row.status as MessageStatus | null,
      type: shownType(row.content_type),
      hasMedia: row.has_media,
      content: parseJson<StoredContent>(row.content),
      source: row.source,
      sentAt: row.occurred_at,
      deliveredAt: row.delivered_at,
      readAt: row.read_at,
      playedAt: row.played_at,
      failedAt: row.failed_at,
      error: readMessageError(row),
      editedAt: row.edited_at,
      deletedAt: row.deleted_at,
      deletedScope: deletedScopeOf(row.deleted_scope),
      reactions:
        (row.wa_message_id !== null &&
          reactions.get(reactionKey(row.chat_id, row.wa_message_id))) ||
        [],
      // The file of a deleted message is gone, or about to be.
      media: row.media_status && {
        id: row.id,
        status: (row.deleted_at
          ? "unavailable"
          : row.media_status.toLowerCase()) as MediaStatus,
      },
      sentByAgent:
        (row.sent_by_agent_id !== null && agents.get(row.sent_by_agent_id)) ||
        null,
    });
  }

  /** The agents that sent these messages, in one read. A deleted one too: its
   *  message keeps its name and colour. */
  private async sendingAgents(
    accountId: string,
    rows: MessageRow[],
  ): Promise<Map<string, AgentRefDTO>> {
    const ids = [...new Set(rows.flatMap((row) => row.sent_by_agent_id ?? []))];
    if (ids.length === 0) return new Map();
    const agents = await prisma.agent.findMany({
      where: { account_id: accountId, id: { in: ids } },
      select: { id: true, name: true, color: true },
    });
    return new Map(agents.map((agent) => [agent.id, agent]));
  }

  /**
   * The messages with their reactions, read for the whole page at once. A
   * reaction is a `reaction` row that names the provider's id of its message,
   * and not our row: it can come before the message. What a message shows is
   * the newest row of each person (ours, the member of a group, or the person
   * of the chat), unless that one removed it; one that Pingo sends counts
   * once the channel took it. As `shownReaction`
   * (`core/database/save-message-reaction`) and the connector decide.
   */
  private async toMessages(
    accountId: string,
    rows: MessageRow[],
  ): Promise<ChatMessage[]> {
    const targets = rows.flatMap((row) =>
      row.wa_message_id === null ? [] : [row.wa_message_id],
    );
    const found =
      targets.length === 0
        ? []
        : await prisma.message.findMany({
            where: {
              chat_id: { in: [...new Set(rows.map((row) => row.chat_id))] },
              content_type: REACTION_CARRIER_TYPE,
              target_wa_message_id: { in: targets },
              OR: [
                { status: null },
                {
                  status: {
                    notIn: ["PENDING", "SENDING", "FAILED", "UNCERTAIN"],
                  },
                },
              ],
            },
            select: {
              chat_id: true,
              target_wa_message_id: true,
              type: true,
              sender_jid: true,
              sender_name: true,
              content: true,
              occurred_at: true,
              chat: { select: { is_group: true } },
            },
            orderBy: [
              { occurred_at: "asc" },
              { created_at: "asc" },
              { id: "asc" },
            ],
          });
    // The newest of each person replaces the older ones.
    const newest = new Map<string, Map<string, MessageReaction>>();
    for (const reaction of found) {
      const key = reactionKey(
        reaction.chat_id,
        reaction.target_wa_message_id ?? "",
      );
      const reactor =
        reaction.type === "OUTBOUND"
          ? "me"
          : reaction.chat.is_group
            ? `jid:${reaction.sender_jid ?? ""}`
            : "them";
      const ofMessage = newest.get(key) ?? new Map<string, MessageReaction>();
      // Deleted first, so that it takes the place of the newest in the order.
      ofMessage.delete(reactor);
      ofMessage.set(reactor, {
        emoji: reactionEmojiOf(reaction.content),
        fromMe: reaction.type === "OUTBOUND",
        senderName: reaction.sender_name,
        reactedAt: reaction.occurred_at,
      });
      newest.set(key, ofMessage);
    }
    const reactions = new Map<string, MessageReaction[]>();
    for (const [key, ofMessage] of newest) {
      reactions.set(
        key,
        // One without an emoji removed the reaction.
        [...ofMessage.values()].filter(({ emoji }) => emoji !== ""),
      );
    }
    const agents = await this.sendingAgents(accountId, rows);
    return rows.map((row) => this.toMessage(row, reactions, agents));
  }

  async findChat(
    accountId: string,
    deviceId: string,
    jid: string,
  ): Promise<Chat | null> {
    try {
      const row = await prisma.chat.findFirst({
        select: CHAT,
        where: {
          account_id: accountId,
          device_id: deviceId,
          jid,
          deleted_at: null,
        },
      });
      return row ? this.toChat(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findChatById(
    accountId: string,
    deviceId: string,
    id: string,
  ): Promise<Chat | null> {
    const [chat] = await this.findChats(accountId, deviceId, [id], true);
    return chat ?? null;
  }

  async findChatsById(
    accountId: string,
    deviceId: string,
    ids: string[],
  ): Promise<Chat[]> {
    return this.findChats(accountId, deviceId, ids, false);
  }

  private async findChats(
    accountId: string,
    deviceId: string,
    ids: string[],
    liveOnly: boolean,
  ): Promise<Chat[]> {
    if (ids.length === 0) return [];
    try {
      const rows = await prisma.chat.findMany({
        select: CHAT,
        where: {
          account_id: accountId,
          device_id: deviceId,
          id: { in: ids },
          ...(liveOnly ? { deleted_at: null } : {}),
        },
      });
      return rows.map((row) => this.toChat(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findChatByPhone(
    accountId: string,
    deviceId: string,
    phone: string,
  ): Promise<Chat | null> {
    try {
      // The person the chat's channel gave this phone for. One chat per
      // contact and device; the order only matters for a chat not linked yet.
      const row = await prisma.chat.findFirst({
        select: CHAT,
        where: {
          account_id: accountId,
          device_id: deviceId,
          is_group: false,
          deleted_at: null,
          OR: Object.entries(CHAT_CHANNEL).map(([type, channel]) => ({
            type: type as DeviceType,
            contact: {
              identities: {
                some: { channel, identifier_type: "PHONE", external_id: phone },
              },
            },
          })),
        },
        orderBy: { last_inbound_at: { sort: "desc", nulls: "last" } },
      });
      return row ? this.toChat(row) : null;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listChatsByContact(
    accountId: string,
    contactId: string,
    limit: number,
  ): Promise<Chat[]> {
    try {
      const rows = await prisma.chat.findMany({
        select: CHAT,
        where: {
          account_id: accountId,
          contact_id: contactId,
          deleted_at: null,
          device: { is_notifier: false },
        },
        orderBy: [
          { last_message_at: { sort: "desc", nulls: "last" } },
          { id: "desc" },
        ],
        take: limit,
      });
      return rows.map((row) => this.toChat(row));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listChats(
    accountId: string,
    deviceId: string,
    filter: ListChatsFilter,
  ): Promise<Chat[]> {
    try {
      const search = filter.search?.trim();
      const query = (db: Prisma.TransactionClient) => db.$queryRaw<
        { id: string }[]
      >`
        SELECT c.id FROM chat c
        WHERE c.account_id = ${accountId} AND c.device_id = ${deviceId}
          AND c.deleted_at IS NULL
          ${search ? chatSearch(accountId, search) : Prisma.empty}
        ORDER BY c.last_message_at DESC NULLS LAST, c.id DESC
        LIMIT ${filter.limit}`;
      const ids = (await (search ? bounded(query) : query(prisma))).map(
        ({ id }) => id,
      );
      return inOrderOf(ids, await this.findChatsById(accountId, deviceId, ids));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listInbox(
    accountId: string,
    {
      deviceIds,
      types,
      tab,
      search,
      from,
      to,
      chatIds,
      assignee,
      after,
      limit,
    }: InboxFilter,
  ): Promise<InboxPage> {
    try {
      const term = search?.trim();
      const matches = term ? chatSearch(accountId, term) : Prisma.empty;
      // One more row tells whether there is another page.
      const rows = await bounded(
        (tx) => tx.$queryRaw<{ id: string; last_message_at: Date | null }[]>`
        SELECT c.id, c.last_message_at FROM chat c
        WHERE c.account_id = ${accountId}
          ${
            // A chat with no message ("Nova conversa") is in no list until its
            // first one; read by its id, the dashboard opens it.
            chatIds
              ? Prisma.empty
              : Prisma.sql`AND c.last_message_at IS NOT NULL`
          }
          AND c.deleted_at IS NULL
          ${notOfNotifier("c")}
          ${deviceIds ? Prisma.sql`AND c.device_id = ANY(${deviceIds}::text[])` : Prisma.empty}
          ${types ? Prisma.sql`AND c.type::text = ANY(${types}::text[])` : Prisma.empty}
          ${chatIds ? Prisma.sql`AND c.id = ANY(${chatIds}::text[])` : Prisma.empty}
          ${TAB_FILTER[tab]}
          ${
            assignee === undefined
              ? Prisma.empty
              : assignee === "user"
                ? Prisma.sql`AND c.assignee_user_id IS NOT NULL`
                : assignee === "none"
                  ? Prisma.sql`AND c.assignee_user_id IS NULL AND c.assignee_agent_id IS NULL`
                  : Prisma.sql`AND c.assignee_agent_id = ${assignee.agentId}`
          }
          ${from ? Prisma.sql`AND c.last_message_at >= ${from}` : Prisma.empty}
          ${to ? Prisma.sql`AND c.last_message_at <= ${to}` : Prisma.empty}
          ${matches}
          ${
            after
              ? Prisma.sql`AND (c.last_message_at, c.id) < (${after.at}, ${after.id})`
              : Prisma.empty
          }
        ORDER BY c.last_message_at DESC, c.id DESC
        LIMIT ${limit + 1}`,
      );
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      return {
        chats: await this.findChatPreviews(
          accountId,
          page.map(({ id }) => id),
        ),
        next:
          rows.length > limit && last?.last_message_at
            ? { at: last.last_message_at, id: last.id }
            : null,
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findChatPreviews(
    accountId: string,
    chatIds: string[],
  ): Promise<ChatPreview[]> {
    if (chatIds.length === 0) return [];
    try {
      const rows = await prisma.chat.findMany({
        select: PREVIEW,
        where: {
          account_id: accountId,
          id: { in: chatIds },
          deleted_at: null,
          device: { is_notifier: false },
        },
      });
      return inOrderOf(chatIds, rows).map((row) => {
        const person = personOf(row);
        return new ChatPreview(
          this.toChat(row),
          this.toLastMessage(row),
          person.avatarKey,
          {
            waitingSince: row.waiting_since,
            hasPostMessages: row.has_post_messages,
          },
          person.avatarRef,
        );
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countUnreadChats(accountId: string): Promise<number> {
    try {
      const [row] = await prisma.$queryRaw<[{ count: number }]>`
        SELECT count(*)::int AS count FROM chat
        WHERE account_id = ${accountId} AND unread_count > 0
          AND deleted_at IS NULL
          ${notOfNotifier("chat")}`;
      return row.count;
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async deleteChat(
    accountId: string,
    chatId: string,
    now: Date,
  ): Promise<boolean> {
    try {
      return await prisma.$transaction(async (tx) => {
        // The chat first: a message's save takes it too (`message_sync_chat`),
        // so one that lands meanwhile is either seen here or waits for us.
        const [chat] = await tx.$queryRaw<{ has_newer: boolean }[]>`
          SELECT COALESCE(last_message_at > ${now}::timestamp, false) AS has_newer
          FROM chat WHERE id = ${chatId} AND account_id = ${accountId}
          FOR UPDATE`;
        if (!chat) return false;
        // A message newer than the request wins: the chat stays.
        if (chat.has_newer) return true;
        // The trigger `chat_live` tells the dashboard, once it is deleted.
        await tx.$executeRaw`
          UPDATE chat SET
            deleted_at = COALESCE(deleted_at, ${now}::timestamp),
            waiting_since = NULL
          WHERE id = ${chatId}`;
        // Deleting is final: what the person sends afterwards is dropped
        // (`inbound_dropped`), and a conversation a user starts is a new chat.
        // Read only in Pingo: no receipt goes to the person (`readReceiptTargetInternal`
        // reads the rows of one mark, by its time).
        await tx.message.updateMany({
          where: {
            chat_id: chatId,
            type: "INBOUND",
            read_at: null,
            ...NOT_A_CARRIER,
          },
          data: { read_at: now },
        });
        return true;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async findMessage(
    accountId: string,
    deviceId: string,
    id: string,
  ): Promise<ChatMessage | null> {
    const [message] = await this.findMessages(accountId, deviceId, [id]);
    return message ?? null;
  }

  findMessages(
    accountId: string,
    deviceId: string,
    ids: string[],
  ): Promise<ChatMessage[]> {
    return this.findMessagesIn(accountId, deviceId, ids, true);
  }

  findMessagesForRelay(
    accountId: string,
    deviceId: string,
    ids: string[],
  ): Promise<ChatMessage[]> {
    return this.findMessagesIn(accountId, deviceId, ids, false);
  }

  private async findMessagesIn(
    accountId: string,
    deviceId: string,
    ids: string[],
    liveOnly: boolean,
  ): Promise<ChatMessage[]> {
    if (ids.length === 0) return [];
    try {
      const rows = await prisma.message.findMany({
        omit: WITHOUT_RAW,
        include: WITH_JID,
        where: {
          account_id: accountId,
          device_id: deviceId,
          id: { in: ids },
          ...NOT_A_CARRIER,
          ...(liveOnly ? { chat: { deleted_at: null } } : {}),
        },
      });
      return await this.toMessages(accountId, rows);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listMessages(
    accountId: string,
    deviceId: string,
    { chatId, before, after, limit }: ListMessagesFilter,
  ): Promise<ChatMessage[]> {
    try {
      const rows = await prisma.message.findMany({
        omit: WITHOUT_RAW,
        include: WITH_JID,
        where: {
          account_id: accountId,
          device_id: deviceId,
          ...NOT_A_CARRIER,
          ...(chatId === undefined ? {} : { chat_id: chatId }),
          ...(before
            ? {
                // The OR alone cannot use the index: each older page would
                // read again everything newer than it.
                occurred_at: { lte: before.sentAt },
                OR: [
                  { occurred_at: { lt: before.sentAt } },
                  { occurred_at: before.sentAt, id: { lt: before.id } },
                ],
              }
            : after
              ? {
                  occurred_at: { gte: after.sentAt },
                  OR: [
                    { occurred_at: { gt: after.sentAt } },
                    { occurred_at: after.sentAt, id: { gt: after.id } },
                  ],
                }
              : {}),
        },
        // After a position, the oldest of the newer ones come first.
        orderBy: after
          ? [{ occurred_at: "asc" }, { id: "asc" }]
          : [{ occurred_at: "desc" }, { id: "desc" }],
        take: limit,
      });
      if (after) rows.reverse();
      return await this.toMessages(accountId, rows);
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async deleteForMe(
    accountId: string,
    deviceId: string,
    id: string,
    now: Date,
  ): Promise<"deleted" | "already" | "missing"> {
    try {
      const deleted = await prisma.$executeRaw`
        UPDATE message SET
          content = '{}', content_type = 'system', has_media = false,
          media_mime_type = NULL, media_size = NULL, raw = NULL,
          deleted_at = ${now}, deleted_scope = 'ME'
        WHERE id = ${id} AND account_id = ${accountId}
          AND device_id = ${deviceId} AND deleted_at IS NULL
          -- It would become a message of the chat.
          AND ${notACarrier("message")}`;
      if (deleted > 0) return "deleted";
      const found = await prisma.message.count({
        where: {
          id,
          account_id: accountId,
          device_id: deviceId,
          ...NOT_A_CARRIER,
        },
      });
      return found > 0 ? "already" : "missing";
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async markChatRead(
    accountId: string,
    deviceId: string,
    chatId: string,
    now: Date,
  ): Promise<number> {
    try {
      return await prisma.$transaction(async (tx) => {
        // The trigger changes the chat for each message: first the chat, in
        // the order the connector's saves take them.
        await tx.$executeRaw`SELECT 1 FROM chat
          WHERE id = ${chatId} AND account_id = ${accountId}
            AND device_id = ${deviceId}
          FOR UPDATE`;
        const { count } = await tx.message.updateMany({
          where: {
            account_id: accountId,
            device_id: deviceId,
            chat_id: chatId,
            type: "INBOUND",
            read_at: null,
            // A reaction is nothing to read.
            ...NOT_A_CARRIER,
          },
          data: { read_at: now },
        });
        return count;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async searchMessages(
    accountId: string,
    { deviceIds, chatId, query, before, limit }: SearchMessagesFilter,
  ): Promise<ChatMessage[]> {
    try {
      // The same expression as `message_search_idx`, so it is the one read.
      const found = await bounded(
        (tx) => tx.$queryRaw<{ id: string }[]>`
        SELECT m.id FROM message m
        WHERE m.account_id = ${accountId}
          AND to_tsvector('simple', message_search_text(m.content))
            @@ to_tsquery('simple', ${query})
          AND m.deleted_at IS NULL
          AND ${notACarrier("m")}
          -- Nor the messages of a deleted chat: it left the inbox.
          AND NOT EXISTS (
            SELECT 1 FROM chat c
            WHERE c.id = m.chat_id AND c.deleted_at IS NOT NULL)
          ${notOfNotifier("m")}
          ${deviceIds ? Prisma.sql`AND m.device_id = ANY(${deviceIds}::text[])` : Prisma.empty}
          ${chatId ? Prisma.sql`AND m.chat_id = ${chatId}` : Prisma.empty}
          ${
            before
              ? Prisma.sql`AND (m.occurred_at, m.id) < (${before.sentAt}, ${before.id})`
              : Prisma.empty
          }
        ORDER BY m.occurred_at DESC, m.id DESC
        LIMIT ${limit}`,
      );
      const ids = found.map(({ id }) => id);
      if (ids.length === 0) return [];
      const rows = await prisma.message.findMany({
        omit: WITHOUT_RAW,
        include: WITH_JID,
        where: { account_id: accountId, id: { in: ids }, ...NOT_A_CARRIER },
      });
      return await this.toMessages(accountId, inOrderOf(ids, rows));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async setAssignee(
    accountId: string,
    chatId: string,
    assignee: AssigneeTarget,
  ): Promise<SetAssigneeResult> {
    const userId = assignee?.type === "user" ? assignee.userId : null;
    const agentId = assignee?.type === "agent" ? assignee.agentId : null;
    try {
      if (userId !== null) {
        const users = await prisma.user.count({
          where: { id: userId, account_id: accountId, deleted_at: null },
        });
        if (users === 0) return "assignee_not_found";
      }
      const changed = await prisma.$transaction(async (tx) => {
        const [chat] = await tx.$queryRaw<{ device_id: string }[]>`
          UPDATE chat SET
            assignee_user_id = ${userId}, assignee_agent_id = ${agentId},
            updated_at = now()
          WHERE id = ${chatId} AND account_id = ${accountId}
            AND deleted_at IS NULL
            AND (assignee_user_id IS DISTINCT FROM ${userId}
              OR assignee_agent_id IS DISTINCT FROM ${agentId})
          RETURNING device_id`;
        if (!chat) return false;
        // `chat_live` does not watch these columns: the open inbox is told here.
        await tx.$executeRaw`
          SELECT live_event(${accountId}, 'chat.updated', ${chat.device_id}, ${chatId}, NULL)`;
        return true;
      });
      if (changed) return "set";
      // Nothing written: it was already so, or there is no such chat.
      const chats = await prisma.chat.count({
        where: { id: chatId, account_id: accountId, deleted_at: null },
      });
      return chats > 0 ? "set" : "chat_not_found";
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async claimChatForAgent(
    accountId: string,
    chatId: string,
    agentId: string,
  ): Promise<ChatClaim> {
    try {
      return await prisma.$transaction(async (tx) => {
        const [chat] = await tx.$queryRaw<
          {
            device_id: string;
            assignee_user_id: string | null;
            assignee_agent_id: string | null;
          }[]
        >`
          SELECT device_id, assignee_user_id, assignee_agent_id FROM chat
          WHERE id = ${chatId} AND account_id = ${accountId}
            AND deleted_at IS NULL
          FOR UPDATE`;
        if (!chat) return "chat_not_found";
        if (chat.assignee_agent_id === agentId) return "own";
        if (chat.assignee_user_id !== null || chat.assignee_agent_id !== null) {
          return "taken";
        }
        await tx.$executeRaw`
          UPDATE chat SET assignee_agent_id = ${agentId}, updated_at = now()
          WHERE id = ${chatId}`;
        await tx.$executeRaw`
          SELECT live_event(${accountId}, 'chat.updated', ${chat.device_id}, ${chatId}, NULL)`;
        return "claimed";
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async reassignAgentChats(
    accountId: string,
    agentId: string,
    userId: string | null,
  ): Promise<number> {
    try {
      return await prisma.$transaction(async (tx) => {
        const moved = await tx.$queryRaw<
          { id: string; device_id: string; deleted: boolean }[]
        >`
          UPDATE chat SET
            assignee_agent_id = NULL, assignee_user_id = ${userId},
            updated_at = now()
          WHERE account_id = ${accountId} AND assignee_agent_id = ${agentId}
            AND (${userId}::text IS NULL OR EXISTS (
              SELECT 1 FROM "user" u
              WHERE u.id = ${userId} AND u.account_id = ${accountId}
                AND u.deleted_at IS NULL))
          RETURNING id, device_id, deleted_at IS NOT NULL AS deleted`;
        const live = moved.filter((chat) => !chat.deleted);
        if (live.length > 0) {
          await tx.$executeRaw`
            SELECT live_event(${accountId}, 'chat.updated', t.device_id, t.id, NULL)
            FROM unnest(
              ${live.map((chat) => chat.device_id)}::text[],
              ${live.map((chat) => chat.id)}::text[]) AS t(device_id, id)`;
        }
        return moved.length;
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async countChatsByAgent(accountId: string): Promise<Map<string, number>> {
    try {
      const rows = await prisma.$queryRaw<
        { agent_id: string; chats: number }[]
      >`
        SELECT assignee_agent_id AS agent_id, count(*)::int AS chats FROM chat
        WHERE account_id = ${accountId} AND assignee_agent_id IS NOT NULL
          AND deleted_at IS NULL
        GROUP BY assignee_agent_id`;
      return new Map(rows.map((row) => [row.agent_id, row.chats]));
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async responseTimes(
    accountId: string,
    { from, to, deviceId }: ReportPeriod & { deviceId?: string | undefined },
  ): Promise<ResponseTimes> {
    try {
      // A turn is a run of messages of one side; the start of the next turn
      // of a chat is the answer to this one.
      const rows = await bounded(
        (tx) => tx.$queryRaw<ResponseTimeRow[]>`
        WITH counted AS (
          SELECT m.id, m.chat_id, m.device_id, m.type, m.occurred_at,
                 lag(m.type) OVER turn AS previous
          FROM message m
          JOIN chat c ON c.id = m.chat_id
          WHERE m.account_id = ${accountId}
            AND m.device_id IN ${reportDevices(accountId, deviceId)}
            AND m.occurred_at >= ${from}::timestamp
            AND c.account_id = ${accountId}
            AND c.deleted_at IS NULL
            AND NOT c.is_group
            AND ${countsInReports("m")}
          WINDOW turn AS (PARTITION BY m.chat_id ORDER BY m.occurred_at, m.id)
        ),
        turns AS (
          SELECT device_id, type, occurred_at,
                 lead(occurred_at) OVER (
                   PARTITION BY chat_id ORDER BY occurred_at, id) AS answered_at
          FROM counted
          WHERE previous IS DISTINCT FROM type
        ),
        waits AS (
          SELECT device_id,
                 EXTRACT(EPOCH FROM answered_at - occurred_at)::float8 AS seconds
          FROM turns
          WHERE type = 'INBOUND' AND occurred_at < ${to}::timestamp
        )
        SELECT device_id,
               (GROUPING(device_id) = 1) AS is_total,
               count(seconds)::int AS answered,
               (count(*) - count(seconds))::int AS waiting,
               avg(seconds)::float8 AS average,
               (percentile_cont(0.5) WITHIN GROUP (ORDER BY seconds))::float8 AS median
        FROM waits
        GROUP BY GROUPING SETS ((device_id), ())
        ORDER BY device_id`,
      );
      return {
        total: statsOf(rows.find((row) => row.is_total)),
        byDevice: rows.flatMap((row) =>
          row.is_total || row.device_id === null
            ? []
            : [{ deviceId: row.device_id, ...statsOf(row) }],
        ),
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async listUnanswered(
    accountId: string,
    { deviceId, since, includeGroups, limit }: UnansweredFilter,
  ): Promise<UnansweredChats> {
    try {
      // The literal predicate of the "waiting" tab, for `chat_waiting_idx`.
      const rows = await bounded(
        (tx) => tx.$queryRaw<{ id: string; total: number }[]>`
        SELECT c.id, count(*) OVER ()::int AS total FROM chat c
        WHERE c.account_id = ${accountId}
          AND c.deleted_at IS NULL
          AND c.waiting_since IS NOT NULL
          ${notOfNotifier("c")}
          ${deviceId ? Prisma.sql`AND c.device_id = ${deviceId}` : Prisma.empty}
          ${includeGroups ? Prisma.empty : Prisma.sql`AND NOT c.is_group`}
          ${since?.from ? Prisma.sql`AND c.waiting_since >= ${since.from}::timestamp` : Prisma.empty}
          ${since?.to ? Prisma.sql`AND c.waiting_since < ${since.to}::timestamp` : Prisma.empty}
        ORDER BY c.waiting_since, c.id
        LIMIT ${limit}`,
      );
      return {
        total: rows[0]?.total ?? 0,
        chats: await this.findChatPreviews(
          accountId,
          rows.map(({ id }) => id),
        ),
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async dailyActivity(
    accountId: string,
    { from, to, timeZone, deviceId }: DailyActivityQuery,
  ): Promise<DailyActivity[]> {
    try {
      // `occurred_at` is UTC without a zone. Grouped by position: the day's
      // expression carries a parameter, which Postgres would not match twice.
      return await bounded(
        (tx) => tx.$queryRaw<DailyActivity[]>`
        SELECT m.device_id AS "deviceId",
               to_char(
                 m.occurred_at AT TIME ZONE 'UTC' AT TIME ZONE ${timeZone},
                 'YYYY-MM-DD') AS day,
               count(DISTINCT m.chat_id)::int AS chats,
               (count(*) FILTER (WHERE m.type = 'INBOUND'))::int AS inbound,
               (count(*) FILTER (WHERE m.type = 'OUTBOUND'))::int AS outbound
        FROM message m
        JOIN chat c ON c.id = m.chat_id
        WHERE m.account_id = ${accountId}
          AND m.device_id IN ${reportDevices(accountId, deviceId)}
          AND m.occurred_at >= ${from}::timestamp
          AND m.occurred_at < ${to}::timestamp
          AND c.account_id = ${accountId}
          AND c.deleted_at IS NULL
          AND ${countsInReports("m")}
        GROUP BY 1, 2
        ORDER BY 2, 1`,
      );
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async clearRawInternal(before: Date): Promise<number> {
    try {
      let total = 0;
      for (;;) {
        // Only the message is locked, never its chat, and never one in use.
        const cleared = await prisma.$executeRaw`
          UPDATE message SET raw = NULL
          WHERE id IN (
            SELECT m.id FROM message m
            WHERE m.raw IS NOT NULL
              AND m.created_at < ${before}
              -- A file too large to store is read live, from what raw says.
              AND (NOT m.has_media
                OR m.media_status IN ('STORED', 'UNAVAILABLE')
                OR (m.media_status = 'NOT_STORED' AND m.content_type = 'mention'))
            LIMIT ${RAW_BATCH}
            FOR UPDATE OF m SKIP LOCKED)`;
        total += cleared;
        if (cleared < RAW_BATCH) break;
      }
      for (;;) {
        // What a send sent, once nothing can send it any more. From then on
        // it cannot be sent again either.
        const cleared = await prisma.$executeRaw`
          UPDATE message SET outgoing = NULL
          WHERE id IN (
            SELECT m.id FROM message m
            WHERE m.outgoing IS NOT NULL
              AND m.created_at < ${before}
              AND m.status NOT IN ('PENDING', 'SENDING', 'UNCERTAIN')
            LIMIT ${RAW_BATCH}
            FOR UPDATE OF m SKIP LOCKED)`;
        total += cleared;
        if (cleared < RAW_BATCH) return total;
      }
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  async readReceiptTargetInternal(
    chatId: string,
    readAt: Date,
    limit: number,
  ): Promise<(ReadReceiptTarget & { deviceType: DeviceType }) | null> {
    try {
      const chat = await prisma.chat.findUnique({
        where: { id: chatId },
        select: {
          account_id: true,
          jid: true,
          close_window_at: true,
          ...CHAT_PERSON,
        },
      });
      if (!chat) return null;
      const read = await prisma.message.findMany({
        where: {
          chat_id: chatId,
          device_id: chat.device_id,
          type: "INBOUND",
          // The rows of this mark only: one read by another path (a later
          // mark, a delete) owes no receipt from this job.
          read_at: readAt,
          wa_message_id: { not: null },
          deleted_at: null,
        },
        orderBy: [{ occurred_at: "desc" }, { id: "desc" }],
        take: limit,
        select: { wa_message_id: true, sender_jid: true },
      });
      if (read.length === 0) return null;
      return {
        accountId: chat.account_id,
        deviceId: chat.device_id,
        deviceType: chat.type,
        chatId,
        jid: chat.jid,
        igsid: personOf(chat).igsid,
        windowClosesAt: chat.close_window_at,
        messages: read.map((row) => ({
          waMessageId: row.wa_message_id!,
          senderJid: row.sender_jid,
        })),
      };
    } catch (error) {
      throw mapPrismaError(error);
    }
  }
}
