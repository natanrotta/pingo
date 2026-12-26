import type { DeviceType, UserAvatarRef } from "@pingo/shared-types";
import type { NewAccountEvent } from "@modules/activity/domain/entity/account-event.entity";
import {
  agentOrigin,
  type AssigneeTarget,
  type ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";
import {
  assignedPayload,
  assigneeTarget,
} from "@modules/activity/domain/value-object/assignment";
import {
  Chat,
  type ChatAssignee,
  type ChatProps,
  toAssigneeDTO,
} from "@modules/conversations/domain/entity/chat.entity";
import {
  ChatMessage,
  type ChatMessageProps,
} from "@modules/conversations/domain/entity/chat-message.entity";
import {
  ChatPreview,
  type InboxState,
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
import { searchFold } from "@shared/util/search-terms";
import { chatIdOf, makeChatMessageProps } from "./chat.factory";

type Owned<T> = T & { accountId: string };
type ChatRow = Owned<ChatProps> &
  Partial<InboxState> & { answeredAt?: Date | null; deletedAt?: Date | null };

/** Drops the account, which the entities do not carry. */
const propsOf = <T>({ accountId: _accountId, ...props }: Owned<T>): T =>
  props as T;

const chatPropsOf = ({
  answeredAt: _answeredAt,
  waitingSince: _waitingSince,
  hasPostMessages: _hasPostMessages,
  deletedAt: _deletedAt,
  ...row
}: ChatRow): ChatProps => propsOf(row);

const isWith = (
  current: ChatAssignee | null,
  assignee: InboxFilter["assignee"],
): boolean => {
  if (assignee === undefined) return true;
  if (assignee === "none") return current === null;
  if (assignee === "both") return current !== null;
  if (assignee === "user" || assignee === "agent")
    return current?.type === assignee;
  if ("userId" in assignee)
    return current?.type === "user" && current.id === assignee.userId;
  return current?.type === "agent" && current.id === assignee.agentId;
};

/** Newest first, the id breaking a tie. */
const newestFirst = (
  a: { sentAt: Date; id: string },
  b: { sentAt: Date; id: string },
): number => b.sentAt.getTime() - a.sentAt.getTime() || (a.id < b.id ? 1 : -1);

const isBefore = (
  message: { sentAt: Date; id: string },
  position: { sentAt: Date; id: string },
): boolean =>
  message.sentAt < position.sentAt ||
  (message.sentAt.getTime() === position.sentAt.getTime() &&
    message.id < position.id);

/** What a report counts, as the SQL does: no reaction, no notice, no send
 *  that failed. */
const countsInReports = (message: ChatMessageProps): boolean =>
  !["reaction", "revoke", "system"].includes(message.type) &&
  !/^(comment|mention):/.test(message.waMessageId ?? "") &&
  !(message.fromMe && message.status === "FAILED");

const statsOf = (waits: (number | null)[]): ResponseTimeStats => {
  const seconds = waits
    .filter((wait): wait is number => wait !== null)
    .sort((a, b) => a - b);
  const middle = seconds.length / 2;
  return {
    answered: seconds.length,
    waiting: waits.length - seconds.length,
    averageSeconds:
      seconds.length === 0
        ? null
        : seconds.reduce((sum, wait) => sum + wait, 0) / seconds.length,
    medianSeconds:
      seconds.length === 0
        ? null
        : seconds.length % 2 === 1
          ? seconds[Math.floor(middle)]!
          : (seconds[middle - 1]! + seconds[middle]!) / 2,
  };
};

/** In-memory inbox for specs. The `add*` methods play the connector. A row
 *  belongs to the account given here unless the spec passes another `accountId`. */
export class InMemoryConversationsRepository implements IConversationsRepository {
  private readonly chats: ChatRow[] = [];
  private readonly messages: Owned<ChatMessageProps>[] = [];
  private readonly senders = new Map<string, string>();
  private readonly users = new Map<
    string,
    { accountId: string; name: string; avatarRef: UserAvatarRef }
  >();
  private readonly agents = new Map<
    string,
    Extract<ChatAssignee, { type: "agent" }>
  >();
  /** How many times the assignee of a chat was written, for specs. */
  assigneeWrites = 0;
  /** What the account's log got. */
  readonly events: NewAccountEvent[] = [];

  constructor(private readonly defaultAccountId = "account-1") {}

  addChat({
    accountId = this.defaultAccountId,
    ...overrides
  }: Partial<ChatProps & InboxState> &
    Pick<ChatProps, "deviceId" | "jid"> & {
      accountId?: string;
      answeredAt?: Date | null;
      deletedAt?: Date | null;
    }): void {
    this.chats.push({
      accountId,
      id: chatIdOf(overrides.jid),
      type: "WHATSAPP",
      phone: null,
      name: null,
      username: null,
      isGroup: overrides.jid?.endsWith("@g.us") ?? false,
      lastMessageAt: new Date("2025-01-01"),
      lastInboundAt: new Date("2025-01-01"),
      unreadCount: 0,
      windowClosesAt: null,
      ...overrides,
    });
  }

  addMessage({
    accountId = this.defaultAccountId,
    ...overrides
  }: Partial<ChatMessageProps> &
    Pick<ChatMessageProps, "deviceId" | "chatJid"> & {
      accountId?: string;
    }): ChatMessage {
    const props = makeChatMessageProps(overrides);
    this.messages.push({ ...props, accountId });
    return new ChatMessage(props);
  }

  async findChat(
    accountId: string,
    deviceId: string,
    jid: string,
  ): Promise<Chat | null> {
    return this.chat(
      (chat) =>
        chat.accountId === accountId &&
        chat.deviceId === deviceId &&
        chat.jid === jid,
    );
  }

  async findChatById(
    accountId: string,
    deviceId: string,
    id: string,
  ): Promise<Chat | null> {
    return (await this.findChatsById(accountId, deviceId, [id]))[0] ?? null;
  }

  async findChatsById(
    accountId: string,
    deviceId: string,
    ids: string[],
  ): Promise<Chat[]> {
    return this.chats
      .filter(
        (chat) =>
          chat.accountId === accountId &&
          chat.deviceId === deviceId &&
          ids.includes(chat.id),
      )
      .map((row) => new Chat(chatPropsOf(row)));
  }

  async findChatByPhone(
    accountId: string,
    deviceId: string,
    phone: string,
  ): Promise<Chat | null> {
    const matches = (chat: ChatRow) =>
      chat.accountId === accountId &&
      chat.deviceId === deviceId &&
      chat.phone === phone &&
      !chat.isGroup;
    // Like Prisma: the row where the person wrote comes first.
    return (
      this.chat((chat) => matches(chat) && chat.lastInboundAt !== null) ??
      this.chat(matches)
    );
  }

  async listChatsByContact(
    accountId: string,
    contactId: string,
    limit: number,
  ): Promise<Chat[]> {
    return this.chats
      .filter(
        (chat) =>
          chat.accountId === accountId &&
          chat.contactId === contactId &&
          !chat.deletedAt,
      )
      .sort(
        (a, b) =>
          (b.lastMessageAt?.getTime() ?? -1) -
            (a.lastMessageAt?.getTime() ?? -1) || (a.id < b.id ? 1 : -1),
      )
      .slice(0, limit)
      .map((row) => new Chat(chatPropsOf(row)));
  }

  async listChats(
    accountId: string,
    deviceId: string,
    options: ListChatsFilter,
  ): Promise<Chat[]> {
    const search = options.search?.toLowerCase() ?? "";
    return this.chats
      .filter(
        (chat) =>
          chat.accountId === accountId &&
          chat.deviceId === deviceId &&
          !chat.deletedAt &&
          `${chat.name ?? ""} ${chat.phone ?? ""}`
            .toLowerCase()
            .includes(search),
      )
      .slice(0, options.limit)
      .map((row) => new Chat(chatPropsOf(row)));
  }

  async listInboxAssignees(
    accountId: string,
    deviceIds?: string[],
  ): Promise<ChatAssignee[]> {
    const owners = new Map<string, ChatAssignee>();
    for (const chat of this.chats) {
      if (
        chat.accountId === accountId &&
        !chat.deletedAt &&
        chat.lastMessageAt &&
        (!deviceIds || deviceIds.includes(chat.deviceId)) &&
        chat.assignee
      ) {
        owners.set(chat.assignee.type + chat.assignee.id, chat.assignee);
      }
    }
    return [...owners.values()];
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
    const term = searchFold(search ?? "");
    const now = new Date();
    const tabs: Record<InboxFilter["tab"], (chat: ChatRow) => boolean> = {
      all: () => true,
      unread: (chat) => chat.unreadCount > 0,
      waiting: (chat) => Boolean(chat.waitingSince),
      groups: (chat) => chat.isGroup,
    };
    const found = this.chats
      .filter(
        (chat) =>
          chat.accountId === accountId &&
          // Read by its id, a chat with no message yet is found too.
          (chat.lastMessageAt !== null || chatIds !== undefined) &&
          !chat.deletedAt &&
          (!deviceIds || deviceIds.includes(chat.deviceId)) &&
          (!types || types.includes(chat.type)) &&
          (!chatIds || chatIds.includes(chat.id)) &&
          tabs[tab](chat) &&
          (!reply ||
            (reply === "waiting"
              ? !!chat.waitingSince
              : !!chat.answeredAt && !chat.waitingSince)) &&
          (!window ||
            (chat.type !== "WHATSAPP" &&
              (chat.type !== "INSTAGRAM" || !!chat.windowClosesAt) &&
              (window === "open") ===
                (!!chat.windowClosesAt && chat.windowClosesAt > now))) &&
          isWith(chat.assignee ?? null, assignee) &&
          (!from ||
            (chat.lastMessageAt !== null && chat.lastMessageAt >= from)) &&
          (!to || (chat.lastMessageAt !== null && chat.lastMessageAt <= to)) &&
          searchFold(
            `${chat.name ?? ""} ${chat.phone ?? ""} ${chat.username ?? ""}`,
          ).includes(term),
      )
      // As Postgres sorts them, DESC: one with no message comes first.
      .map((chat) => ({
        sentAt: chat.lastMessageAt ?? new Date(8.64e15),
        id: chat.id,
      }))
      .filter(
        (chat) => !after || isBefore(chat, { sentAt: after.at, id: after.id }),
      )
      .sort(newestFirst)
      .slice(0, limit + 1);
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      chats: await this.findChatPreviews(
        accountId,
        page.map(({ id }) => id),
      ),
      next:
        found.length > limit && last ? { at: last.sentAt, id: last.id } : null,
    };
  }

  async findChatPreviews(
    accountId: string,
    chatIds: string[],
  ): Promise<ChatPreview[]> {
    const rows = chatIds.flatMap(
      (id) =>
        this.chats.find(
          (chat) =>
            chat.accountId === accountId && chat.id === id && !chat.deletedAt,
        ) ?? [],
    );
    return Promise.all(
      rows.map(async (row) => {
        const chat = new Chat(chatPropsOf(row));
        const state = {
          waitingSince: row.waitingSince ?? null,
          hasPostMessages: row.hasPostMessages ?? false,
        };
        const [last] = await this.listMessages(accountId, chat.deviceId, {
          chatId: chat.id,
          limit: 1,
        });
        if (!last) return new ChatPreview(chat, null, null, state);
        const {
          id,
          senderName,
          fromMe,
          status,
          type,
          content,
          error,
          deletedScope,
        } = last.toJSON();
        return new ChatPreview(
          chat,
          {
            id,
            senderName,
            fromMe,
            status,
            type,
            content,
            sentAt: last.sentAt,
            errorReason: error?.reason ?? null,
            deletedScope,
          },
          null,
          state,
        );
      }),
    );
  }

  async countUnreadChats(accountId: string): Promise<number> {
    return this.chats.filter(
      (chat) =>
        chat.accountId === accountId && chat.unreadCount > 0 && !chat.deletedAt,
    ).length;
  }

  async deleteChat(
    accountId: string,
    chatId: string,
    now: Date,
    origin: ChangeOrigin,
  ): Promise<boolean> {
    const chat = this.chats.find(
      (row) => row.accountId === accountId && row.id === chatId,
    );
    if (!chat) return false;
    if (chat.lastMessageAt && chat.lastMessageAt > now) return true;
    if (!chat.deletedAt)
      this.events.push({
        accountId,
        type: "chat.deleted",
        chatId,
        contactId: chat.contactId ?? null,
        assignee: assigneeTarget(toAssigneeDTO(chat.assignee ?? null)),
        origin,
        payload: {
          chatId,
          channel: chat.type,
          deviceId: chat.deviceId,
          isGroup: chat.isGroup,
        },
      });
    chat.deletedAt ??= now;
    chat.waitingSince = null;
    for (const message of this.messages) {
      if (message.chatId === chat.id && !message.fromMe) message.readAt ??= now;
    }
    chat.unreadCount = 0;
    return true;
  }

  /** Whether a chat is deleted, for specs. */
  isDeleted(chatId: string): boolean {
    return Boolean(this.chats.find((row) => row.id === chatId)?.deletedAt);
  }

  async findMessage(
    accountId: string,
    deviceId: string,
    id: string,
  ): Promise<ChatMessage | null> {
    return (await this.findMessages(accountId, deviceId, [id]))[0] ?? null;
  }

  async deleteForMe(
    accountId: string,
    deviceId: string,
    id: string,
    now: Date,
  ): Promise<"deleted" | "already" | "missing"> {
    const row = this.messages.find(
      (message) =>
        message.accountId === accountId &&
        message.deviceId === deviceId &&
        message.id === id,
    );
    if (!row) return "missing";
    if (row.deletedAt) return "already";
    // As the database does: the content and the file go, the place stays.
    Object.assign(row, {
      content: {},
      type: "system",
      hasMedia: false,
      media: null,
      deletedAt: now,
      deletedScope: "ME",
    });
    return "deleted";
  }

  async findMessages(
    accountId: string,
    deviceId: string,
    ids: string[],
  ): Promise<ChatMessage[]> {
    const deleted = new Set(
      this.chats.filter((chat) => chat.deletedAt).map((chat) => chat.id),
    );
    return (await this.findMessagesForRelay(accountId, deviceId, ids)).filter(
      (message) => !deleted.has(message.chatId),
    );
  }

  async findMessagesForRelay(
    accountId: string,
    deviceId: string,
    ids: string[],
  ): Promise<ChatMessage[]> {
    return this.messages
      .filter(
        (message) =>
          message.accountId === accountId &&
          message.deviceId === deviceId &&
          ids.includes(message.id),
      )
      .map((row) => new ChatMessage(propsOf(row)));
  }

  async listMessages(
    accountId: string,
    deviceId: string,
    { chatId, before, after, limit }: ListMessagesFilter,
  ): Promise<ChatMessage[]> {
    const found = this.messages
      .filter(
        (message) =>
          message.accountId === accountId &&
          message.deviceId === deviceId &&
          (chatId === undefined || message.chatId === chatId) &&
          (!before || isBefore(message, before)) &&
          (!after ||
            (!isBefore(message, after) &&
              !(
                message.sentAt.getTime() === after.sentAt.getTime() &&
                message.id === after.id
              ))),
      )
      .sort(newestFirst);
    // After a position, the oldest of the newer ones.
    return (after ? found.slice(-limit) : found.slice(0, limit)).map(
      (row) => new ChatMessage(propsOf(row)),
    );
  }

  /** Each word as a piece of the content, folded: the database finds it at
   *  the start of a word of the text (`message_search_idx`). */
  async searchMessages(
    accountId: string,
    { deviceIds, chatId, query, before, limit }: SearchMessagesFilter,
  ): Promise<ChatMessage[]> {
    const words = query.split(" & ").map((word) => word.replace(/:\*$/, ""));
    return this.messages
      .filter(
        (row) =>
          row.accountId === accountId &&
          row.deletedAt === null &&
          (!deviceIds || deviceIds.includes(row.deviceId)) &&
          (!chatId || row.chatId === chatId) &&
          (!before || isBefore(row, before)),
      )
      .filter((row) => {
        const text = searchFold(JSON.stringify(row.content ?? {}));
        return words.every((word) => text.includes(word));
      })
      .sort(newestFirst)
      .map((row) => new ChatMessage(propsOf(row)))
      .slice(0, limit);
  }

  async clearRawInternal(): Promise<number> {
    return 0;
  }

  async markChatRead(
    accountId: string,
    deviceId: string,
    chatId: string,
    now: Date,
  ): Promise<number> {
    const unread = this.messages.filter(
      (message) =>
        message.accountId === accountId &&
        message.deviceId === deviceId &&
        message.chatId === chatId &&
        !message.fromMe &&
        message.readAt === null,
    );
    for (const message of unread) message.readAt = now;
    // As the trigger does.
    const chat = this.chats.find(
      (row) =>
        row.accountId === accountId &&
        row.deviceId === deviceId &&
        row.id === chatId,
    );
    if (chat) chat.unreadCount = 0;
    return unread.length;
  }

  async readReceiptTargetInternal(
    chatId: string,
    readAt: Date,
    limit: number,
  ): Promise<(ReadReceiptTarget & { deviceType: DeviceType }) | null> {
    const chat = this.chats.find((row) => row.id === chatId);
    if (!chat) return null;
    const read = this.messages
      .filter(
        (message) =>
          message.chatId === chatId &&
          !message.fromMe &&
          message.waMessageId !== null &&
          message.deletedAt === null &&
          message.readAt?.getTime() === readAt.getTime(),
      )
      .sort(newestFirst)
      .slice(0, limit);
    if (read.length === 0) return null;
    return {
      accountId: chat.accountId,
      deviceId: chat.deviceId,
      deviceType: chat.type,
      chatId,
      jid: chat.jid,
      igsid: chat.igsid ?? null,
      windowClosesAt: chat.windowClosesAt,
      messages: read.map((message) => ({
        waMessageId: message.waMessageId!,
        senderJid: this.senders.get(message.id) ?? null,
      })),
    };
  }

  /** A user of the account: only one of them can be given a chat. */
  addUser(
    id: string,
    name = "Ana",
    accountId = this.defaultAccountId,
    avatarRef: UserAvatarRef = "user-01",
  ): void {
    this.users.set(id, { accountId, name, avatarRef });
  }

  /** What the chats of an agent show of it; without it, its id. */
  addAgent(
    agent: Omit<Extract<ChatAssignee, { type: "agent" }>, "type">,
  ): void {
    this.agents.set(agent.id, { type: "agent", ...agent });
  }

  /** Who a chat is with, for specs. */
  assigneeOf(chatId: string): ChatAssignee | null {
    return this.chats.find((row) => row.id === chatId)?.assignee ?? null;
  }

  private liveChat(accountId: string, chatId: string): ChatRow | undefined {
    return this.chats.find(
      (row) =>
        row.accountId === accountId && row.id === chatId && !row.deletedAt,
    );
  }

  private agent(id: string): ChatAssignee {
    return (
      this.agents.get(id) ?? { type: "agent", id, key: id, name: id, color: 0 }
    );
  }

  private assign(
    chat: ChatRow,
    to: ChatAssignee | null,
    origin: ChangeOrigin,
  ): void {
    const from = toAssigneeDTO(chat.assignee ?? null);
    chat.assignee = to;
    this.assigneeWrites += 1;
    const assignee = toAssigneeDTO(to);
    this.events.push({
      accountId: chat.accountId,
      type: "chat.assigned",
      chatId: chat.id,
      contactId: chat.contactId ?? null,
      assignee: assigneeTarget(assignee),
      origin,
      payload: {
        ...assignedPayload(origin.actor, assignee, from),
        channel: chat.type,
        chatId: chat.id,
        deviceId: chat.deviceId,
        isGroup: chat.isGroup,
      },
    });
  }

  async setAssignee(
    accountId: string,
    chatId: string,
    assignee: AssigneeTarget,
    origin: ChangeOrigin,
  ): Promise<SetAssigneeResult> {
    const user =
      assignee?.type === "user" ? this.users.get(assignee.userId) : undefined;
    if (assignee?.type === "user" && user?.accountId !== accountId) {
      return "assignee_not_found";
    }
    const chat = this.liveChat(accountId, chatId);
    if (!chat) return "chat_not_found";
    const next: ChatAssignee | null =
      assignee === null
        ? null
        : assignee.type === "agent"
          ? this.agent(assignee.agentId)
          : {
              type: "user",
              id: assignee.userId,
              name: user?.name ?? "",
              avatarRef: user?.avatarRef ?? "user-01",
            };
    const current = chat.assignee ?? null;
    if (current?.type === next?.type && current?.id === next?.id) return "set";
    this.assign(chat, next, origin);
    return "set";
  }

  async claimChatForAgent(
    accountId: string,
    chatId: string,
    agentId: string,
  ): Promise<ChatClaim> {
    const chat = this.liveChat(accountId, chatId);
    if (!chat) return "chat_not_found";
    if (!chat.assignee) {
      this.assign(chat, this.agent(agentId), agentOrigin(agentId));
      return "claimed";
    }
    return chat.assignee.type === "agent" && chat.assignee.id === agentId
      ? "own"
      : "taken";
  }

  async releaseAgentChats(
    accountId: string,
    agentId: string,
    origin: ChangeOrigin,
  ): Promise<number> {
    const chats = this.chats.filter(
      (row) =>
        row.accountId === accountId &&
        !row.deletedAt &&
        row.assignee?.type === "agent" &&
        row.assignee.id === agentId,
    );
    for (const chat of chats) this.assign(chat, null, origin);
    return chats.length;
  }

  async countChatsByAgent(accountId: string): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (const chat of this.chats) {
      if (
        chat.accountId !== accountId ||
        chat.deletedAt ||
        chat.assignee?.type !== "agent"
      ) {
        continue;
      }
      counts.set(chat.assignee.id, (counts.get(chat.assignee.id) ?? 0) + 1);
    }
    return counts;
  }

  /** The messages a report reads, oldest first: of live chats of the account. */
  private reported(
    accountId: string,
    deviceId: string | undefined,
  ): { message: Owned<ChatMessageProps>; chat: ChatRow }[] {
    return this.messages
      .flatMap((message) => {
        const chat = this.chats.find(
          (row) => row.id === message.chatId && row.accountId === accountId,
        );
        return chat &&
          !chat.deletedAt &&
          message.accountId === accountId &&
          (!deviceId || message.deviceId === deviceId) &&
          countsInReports(message)
          ? [{ message, chat }]
          : [];
      })
      .sort((a, b) => -newestFirst(a.message, b.message));
  }

  async responseTimes(
    accountId: string,
    { from, to, deviceId }: ReportPeriod & { deviceId?: string | undefined },
  ): Promise<ResponseTimes> {
    const waits = new Map<string, (number | null)[]>();
    const open = new Map<
      string,
      { at: Date; list: (number | null)[]; index: number }
    >();
    const last = new Map<string, boolean>();
    for (const { message, chat } of this.reported(accountId, deviceId)) {
      if (chat.isGroup || message.sentAt < from) continue;
      const turned = last.get(chat.id) !== message.fromMe;
      last.set(chat.id, message.fromMe);
      if (!turned) continue;
      const waiting = open.get(chat.id);
      if (message.fromMe) {
        if (!waiting) continue;
        waiting.list[waiting.index] =
          (message.sentAt.getTime() - waiting.at.getTime()) / 1000;
        open.delete(chat.id);
      } else if (message.sentAt < to) {
        const list = waits.get(message.deviceId) ?? [];
        waits.set(message.deviceId, list);
        open.set(chat.id, {
          at: message.sentAt,
          list,
          index: list.push(null) - 1,
        });
      }
    }
    return {
      total: statsOf([...waits.values()].flat()),
      byDevice: [...waits]
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([id, list]) => ({ deviceId: id, ...statsOf(list) })),
    };
  }

  async listUnanswered(
    accountId: string,
    { deviceId, since, assignee, includeGroups, limit }: UnansweredFilter,
  ): Promise<UnansweredChats> {
    const found = this.chats
      .flatMap((chat) =>
        chat.accountId === accountId &&
        !chat.deletedAt &&
        chat.waitingSince &&
        (!deviceId || chat.deviceId === deviceId) &&
        (includeGroups || !chat.isGroup) &&
        isWith(chat.assignee ?? null, assignee) &&
        (!since?.from || chat.waitingSince >= since.from) &&
        (!since?.to || chat.waitingSince < since.to)
          ? [{ id: chat.id, since: chat.waitingSince }]
          : [],
      )
      .sort(
        (a, b) =>
          a.since.getTime() - b.since.getTime() || (a.id < b.id ? -1 : 1),
      );
    return {
      total: found.length,
      chats: await this.findChatPreviews(
        accountId,
        found.slice(0, limit).map(({ id }) => id),
      ),
    };
  }

  async dailyActivity(
    accountId: string,
    { from, to, timeZone, deviceId }: DailyActivityQuery,
  ): Promise<DailyActivity[]> {
    // `en-CA` writes a date as YYYY-MM-DD.
    const dayOf = new Intl.DateTimeFormat("en-CA", { timeZone });
    const days = new Map<string, DailyActivity & { seen: Set<string> }>();
    for (const { message } of this.reported(accountId, deviceId)) {
      if (message.sentAt < from || message.sentAt >= to) continue;
      const day = dayOf.format(message.sentAt);
      const key = `${day} ${message.deviceId}`;
      const row = days.get(key) ?? {
        deviceId: message.deviceId,
        day,
        chats: 0,
        inbound: 0,
        outbound: 0,
        seen: new Set<string>(),
      };
      days.set(key, row);
      row.seen.add(message.chatId);
      row.chats = row.seen.size;
      if (message.fromMe) row.outbound += 1;
      else row.inbound += 1;
    }
    return [...days]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([, { seen: _seen, ...row }]) => row);
  }

  /** Plays `message.sender_jid`, which the entity does not carry. */
  setSender(messageId: string, senderJid: string): void {
    this.senders.set(messageId, senderJid);
  }

  private chat(matches: (chat: ChatRow) => boolean): Chat | null {
    const row = this.chats.find(matches);
    return row ? new Chat(chatPropsOf(row)) : null;
  }
}
