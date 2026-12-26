import { isDeepStrictEqual } from "node:util";
import { lockMember } from "@core/database/active-member";
import {
  appendAccountEvents,
  assigneeTargetOf,
} from "@core/database/append-account-event";
import { assigneeSnapshot, releaseChats } from "@core/database/release-work";
import { bounded } from "@core/database/bounded-read";
import { clearRawInternal } from "./conversation-maintenance";
import { dailyActivity, responseTimes } from "./conversation-reports";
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
import {
  CHAT_CHANNEL,
  CHAT_PERSON,
  personOf,
} from "@core/database/chat-person";
import { prisma } from "@core/database/prisma/prisma-client";
import {
  NOT_A_CARRIER,
  notACarrier,
  shownType,
} from "@core/database/reaction-carrier";
import { pageReactions, reactionKey } from "./conversation-reactions";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import { Prisma } from "@generated/prisma/client";
import type { message as PrismaMessage } from "@generated/prisma/client";
import {
  agentOrigin,
  type AssigneeTarget,
  type ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";
import { assignedPayload } from "@modules/activity/domain/value-object/assignment";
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

/** A live chat and who has it, read under its lock. */
interface LockedChat {
  id: string;
  device_id: string;
  type: DeviceType;
  is_group: boolean;
  contact_id: string | null;
  assignee_user_id: string | null;
  assignee_agent_id: string | null;
}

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

const isWith = (assignee: InboxFilter["assignee"]): Prisma.Sql => {
  switch (assignee) {
    case undefined:
      return Prisma.empty;
    case "user":
      return Prisma.sql`AND c.assignee_user_id IS NOT NULL`;
    case "agent":
      return Prisma.sql`AND c.assignee_agent_id IS NOT NULL`;
    case "both":
      return Prisma.sql`AND (c.assignee_user_id IS NOT NULL OR c.assignee_agent_id IS NOT NULL)`;
    case "none":
      return Prisma.sql`AND c.assignee_user_id IS NULL AND c.assignee_agent_id IS NULL`;
    default:
      return "userId" in assignee
        ? Prisma.sql`AND c.assignee_user_id = ${assignee.userId}`
        : Prisma.sql`AND c.assignee_agent_id = ${assignee.agentId}`;
  }
};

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
const notOfNotifier = (chat: "chat" | "c" | "m"): Prisma.Sql =>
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

const inOrderOf = <T extends { id: string }>(ids: string[], rows: T[]): T[] => {
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => byId.get(id) ?? []);
};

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
    const reactions = await pageReactions(accountId, rows);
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

  async listInboxAssignees(
    accountId: string,
    deviceIds?: string[],
  ): Promise<ChatAssignee[]> {
    try {
      const visible = {
        account_id: accountId,
        deleted_at: null,
        last_message_at: { not: null },
        device: { is_notifier: false },
        ...(deviceIds ? { device_id: { in: deviceIds } } : {}),
      };
      const [users, agents] = await Promise.all([
        prisma.user.findMany({
          where: { assigned_chats: { some: visible } },
          select: { id: true, name: true, avatar_ref: true },
          orderBy: { name: "asc" },
        }),
        prisma.agent.findMany({
          where: { account_id: accountId, chats: { some: visible } },
          select: { id: true, name: true, key: true, color: true },
          orderBy: { name: "asc" },
        }),
      ]);
      return [
        ...users.map(({ id, name, avatar_ref }) => ({
          type: "user" as const,
          id,
          name,
          avatarRef: avatar_ref as UserAvatarRef,
        })),
        ...agents.map((agent) => ({ type: "agent" as const, ...agent })),
      ];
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
      reply,
      window,
      after,
      limit,
    }: InboxFilter,
  ): Promise<InboxPage> {
    try {
      const term = search?.trim();
      // Use the same activity as the wait indicator. A reaction or a
      // system notice changes the preview but does not answer a chat.
      const replyFilter =
        reply === "waiting"
          ? TAB_FILTER.waiting
          : reply === "sent"
            ? Prisma.sql`AND c.answered_at IS NOT NULL AND c.waiting_since IS NULL`
            : Prisma.empty;
      // QR chats and Instagram posts without a Direct have no window.
      // An official number with no inbound message yet requires a template.
      const now = new Date();
      const windowFilter =
        window === "open"
          ? Prisma.sql`AND c.type IN ('WHATSAPP_OFFICIAL', 'INSTAGRAM') AND c.close_window_at > ${now}`
          : window === "closed"
            ? Prisma.sql`AND (c.type = 'WHATSAPP_OFFICIAL' OR (c.type = 'INSTAGRAM' AND c.close_window_at IS NOT NULL))
              AND (c.close_window_at IS NULL OR c.close_window_at <= ${now})`
            : Prisma.empty;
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
          ${replyFilter}
          ${windowFilter}
          ${isWith(assignee)}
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

  async countUnreadChats(
    accountId: string,
    deviceIds?: string[],
  ): Promise<number> {
    try {
      const [row] = await prisma.$queryRaw<[{ count: number }]>`
        SELECT count(*)::int AS count FROM chat
        WHERE account_id = ${accountId} AND unread_count > 0
 ${deviceIds ? Prisma.sql`AND device_id=ANY(${deviceIds}::text[])` : Prisma.empty}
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
    origin: ChangeOrigin,
  ): Promise<boolean> {
    try {
      return await prisma.$transaction(async (tx) => {
        // The chat first: a message's save takes it too (`message_sync_chat`),
        // so one that lands meanwhile is either seen here or waits for us.
        const [chat] = await tx.$queryRaw<
          (LockedChat & { has_newer: boolean; is_told: boolean })[]
        >`
          SELECT COALESCE(last_message_at > ${now}::timestamp, false) AS has_newer,
                 (deleted_at IS NULL ${notOfNotifier("chat")}) AS is_told,
                 id, device_id, type::text AS type, is_group, contact_id,
                 assignee_user_id, assignee_agent_id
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
        if (chat.is_told)
          await appendAccountEvents(tx, {
            accountId,
            type: "chat.deleted",
            chatId,
            contactId: chat.contact_id,
            assignee: assigneeTargetOf(chat),
            origin,
            payload: {
              chatId,
              channel: chat.type,
              deviceId: chat.device_id,
              isGroup: chat.is_group,
            },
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
    origin: ChangeOrigin,
  ): Promise<SetAssigneeResult> {
    try {
      return await prisma.$transaction(async (tx) => {
        if (
          assignee?.type === "user" &&
          !(await lockMember(tx, accountId, assignee.userId))
        )
          return "assignee_not_found";
        const chat = await this.lockAssignee(tx, accountId, chatId);
        if (!chat) return "chat_not_found";
        if (!isDeepStrictEqual(assigneeTargetOf(chat), assignee))
          await this.writeAssignee(tx, accountId, chat, assignee, origin);
        return "set";
      });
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
        const chat = await this.lockAssignee(tx, accountId, chatId);
        if (!chat) return "chat_not_found";
        if (chat.assignee_agent_id === agentId) return "own";
        if (assigneeTargetOf(chat)) return "taken";
        await this.writeAssignee(
          tx,
          accountId,
          chat,
          { type: "agent", agentId },
          agentOrigin(agentId),
        );
        return "claimed";
      });
    } catch (error) {
      throw mapPrismaError(error);
    }
  }

  /** The live chat and who has it, locked until the assignee is written. */
  private async lockAssignee(
    tx: Prisma.TransactionClient,
    accountId: string,
    chatId: string,
  ): Promise<LockedChat | undefined> {
    const [chat] = await tx.$queryRaw<LockedChat[]>`
      SELECT id, device_id, type::text AS type, is_group, contact_id,
             assignee_user_id, assignee_agent_id
      FROM chat
      WHERE id = ${chatId} AND account_id = ${accountId}
        AND deleted_at IS NULL
      FOR UPDATE`;
    return chat;
  }

  private async writeAssignee(
    tx: Prisma.TransactionClient,
    accountId: string,
    chat: LockedChat,
    to: AssigneeTarget,
    origin: ChangeOrigin,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE chat SET
        assignee_user_id = ${to?.type === "user" ? to.userId : null},
        assignee_agent_id = ${to?.type === "agent" ? to.agentId : null},
        updated_at = now()
      WHERE id = ${chat.id} AND account_id = ${accountId}`;
    // `chat_live` does not watch these columns: the open inbox is told here.
    await tx.$executeRaw`
      SELECT live_event(${accountId}, 'chat.updated', ${chat.device_id}, ${chat.id}, NULL)`;
    await appendAccountEvents(tx, {
      accountId,
      type: "chat.assigned",
      chatId: chat.id,
      contactId: chat.contact_id,
      assignee: to,
      origin,
      payload: {
        ...assignedPayload(
          origin.actor,
          await assigneeSnapshot(tx, accountId, to),
          await assigneeSnapshot(tx, accountId, assigneeTargetOf(chat)),
        ),
        channel: chat.type,
        chatId: chat.id,
        deviceId: chat.device_id,
        isGroup: chat.is_group,
      },
    });
  }

  async releaseAgentChats(
    accountId: string,
    agentId: string,
    origin: ChangeOrigin,
  ): Promise<number> {
    try {
      return await prisma.$transaction((tx) =>
        releaseChats(tx, accountId, { type: "agent", agentId }, origin),
      );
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

  readonly responseTimes = responseTimes;
  async listUnanswered(
    accountId: string,
    { deviceId, since, assignee, includeGroups, limit }: UnansweredFilter,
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
          ${isWith(assignee)}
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

  readonly dailyActivity = dailyActivity;
  readonly clearRawInternal = clearRawInternal;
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
