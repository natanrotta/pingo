import type {
  InboxAssigneeFilter,
  InboxReply,
  InboxWindow,
  AssigneeFilter,
  DeviceType,
  InboxTab,
} from "@pingo/shared-types";
import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";
import type { ReadReceiptTarget } from "../provider/channel.interface";
import { Chat, type ChatAssignee } from "../entity/chat.entity";
import { ChatMessage } from "../entity/chat-message.entity";
import { ChatPreview } from "../entity/chat-preview.entity";
import type { PagePosition } from "@shared/util/page-cursor";

/** A position in a chat, newest to oldest. The id breaks a tie between messages
 *  of the same second, so none is skipped or repeated. */
export interface MessagePosition {
  sentAt: Date;
  id: string;
}

/** The period of a report: `from` counts, `to` does not. */
export interface ReportPeriod {
  from: Date;
  to: Date;
}

/** How long people waited for the first answer. */
export interface ResponseTimeStats {
  /** Waits that began in the period and were answered, at any time since. */
  answered: number;
  /** Waits that began in the period and have no answer yet. */
  waiting: number;
  averageSeconds: number | null;
  medianSeconds: number | null;
}

export interface ResponseTimes {
  total: ResponseTimeStats;
  /** Only the devices with a wait in the period. */
  byDevice: (ResponseTimeStats & { deviceId: string })[];
}

export interface UnansweredFilter {
  deviceId?: string | undefined;
  /** Only the chats that wait since a moment of this period. */
  since?: Partial<ReportPeriod> | undefined;
  assignee?: AssigneeFilter | undefined;
  includeGroups: boolean;
  limit: number;
}

export interface UnansweredChats {
  /** Every chat that matches, not only the ones returned. */
  total: number;
  /** The longest wait first. */
  chats: ChatPreview[];
}

export interface DailyActivityQuery extends ReportPeriod {
  /** An IANA name: where each day begins. */
  timeZone: string;
  deviceId?: string | undefined;
}

/** One day of one device. A day with no message has no row. */
export interface DailyActivity {
  deviceId: string;
  /** `YYYY-MM-DD`, in the time zone asked. */
  day: string;
  /** Chats with at least one message that day. */
  chats: number;
  inbound: number;
  outbound: number;
}

export interface ListChatsFilter {
  /** Matches the name, the username, or the phone by its digits. */
  search?: string | undefined;
  limit: number;
}

export interface ListMessagesFilter {
  /** Every chat of the device when absent. */
  chatId?: string | undefined;
  /** Only messages older than this position. */
  before?: MessagePosition | undefined;
  /** Only messages newer than this position: then the oldest of them come,
   *  still newest first. Never with `before`. */
  after?: MessagePosition | undefined;
  limit: number;
}

/** The dashboard's inbox: the chats with something in them, the most recent
 *  first (`last_message_at`, then `id`). */
export interface InboxFilter {
  /** Every device of the account when absent. */
  deviceIds?: string[] | undefined;
  types?: DeviceType[] | undefined;
  tab: InboxTab;
  /** A piece of the name, the number or the username. */
  search?: string | undefined;
  /** Only chats whose last message is in this range, both ends included. */
  from?: Date | undefined;
  to?: Date | undefined;
  /** Only these chats, when they match the rest of the filter. Read by its
   *  id, a chat with no message yet ("Nova conversa") is found too; no list
   *  has it until its first message. */
  chatIds?: string[] | undefined;
  assignee?: InboxAssigneeFilter | undefined;
  reply?: InboxReply | undefined;
  window?: InboxWindow | undefined;
  /** Only chats after this one in the list. */
  after?: PagePosition | undefined;
  limit: number;
}

export interface InboxPage {
  chats: ChatPreview[];
  /** Where the next page starts, as the list was read (a chat may have moved
   *  up since); null when there is none. */
  next: PagePosition | null;
}

/** The words of the messages (`message_search_idx`), the newest first. */
export interface SearchMessagesFilter {
  /** Every device of the account when absent. */
  deviceIds?: string[] | undefined;
  chatId?: string | undefined;
  /** A full-text query of whole words and prefixes (`toPrefixQuery`). */
  query: string;
  before?: MessagePosition | undefined;
  limit: number;
}

/** `assignee_not_found`: a user that is not the account's. */
export type SetAssigneeResult = "set" | "chat_not_found" | "assignee_not_found";

/** `own`: it was already this agent's. `taken`: it is with the user or with
 *  another agent. */
export type ChatClaim = "claimed" | "own" | "taken" | "chat_not_found";

/**
 * The inbox of every type of device. The connector, `whatsapp-official` and
 * `instagram` write it: nothing here creates a message, and only Pingo's own
 * state of one (deleted for me, read by us) changes here. A message
 * comes with its reactions (its `reaction` rows), read for the whole page in one
 * query.
 *
 * The tenant of a row is its account. Every method takes the account id and
 * the device id(s) that the CALLER has already resolved with
 * `IDevicesRepository`, by that account, and reads only the rows of both.
 * Never pass a device id that came straight from a request.
 */
export interface IConversationsRepository {
  /** By WhatsApp's id, which only an unofficial chat has. Live chats only,
   *  as `findChatById` and `findChatByPhone`: a deleted one is gone for good. */
  findChat(
    accountId: string,
    deviceId: string,
    jid: string,
  ): Promise<Chat | null>;
  findChatById(
    accountId: string,
    deviceId: string,
    id: string,
  ): Promise<Chat | null>;
  /** Deleted ones too: the events of their messages still go out. */
  findChatsById(
    accountId: string,
    deviceId: string,
    ids: string[],
  ): Promise<Chat[]>;
  /** The live chats of a person, in every device of the account, the one
   *  with the newest message first, at most `limit`. */
  listChatsByContact(
    accountId: string,
    contactId: string,
    limit: number,
  ): Promise<Chat[]>;
  /** `phone` is digits only. */
  findChatByPhone(
    accountId: string,
    deviceId: string,
    phone: string,
  ): Promise<Chat | null>;
  /** Most recent first. */
  listChats(
    accountId: string,
    deviceId: string,
    filter: ListChatsFilter,
  ): Promise<Chat[]>;
  /** Distinct owners across the visible inbox, independent of pagination. */
  listInboxAssignees(
    accountId: string,
    deviceIds?: string[],
  ): Promise<ChatAssignee[]>;
  /** The chats of the account, with the newest message of each. It never
   *  reads the messages: each chat has a copy. */
  listInbox(accountId: string, filter: InboxFilter): Promise<InboxPage>;
  findChatPreviews(
    accountId: string,
    chatIds: string[],
  ): Promise<ChatPreview[]>;
  /** The chats with a message not read, in every device of the account. */
  countUnreadChats(accountId: string, deviceIds?: string[]): Promise<number>;
  /**
   * "Apagar conversa": the chat leaves every list, search and count of the
   * account, for good: its messages stay, what the person sends afterwards
   * is dropped (`inbound_dropped`), and a conversation a user starts with them
   * is a new chat. Its inbound messages are read (in Pingo only, no receipt)
   * and nobody waits in it any more. A message newer than `now` that landed meanwhile wins:
   * the chat stays (true). False when the account has no such chat; one
   * already deleted stays as it was (true).
   */
  deleteChat(
    accountId: string,
    chatId: string,
    now: Date,
    origin: ChangeOrigin,
  ): Promise<boolean>;
  /** Only of a live chat: what was in a deleted one is gone for the user. */
  findMessage(
    accountId: string,
    deviceId: string,
    id: string,
  ): Promise<ChatMessage | null>;
  /** Only of live chats, as `findMessage`. */
  findMessages(
    accountId: string,
    deviceId: string,
    ids: string[],
  ): Promise<ChatMessage[]>;
  /** Of deleted chats too: only for the webhooks of events that were queued
   *  before the chat was deleted (`RelayEventsUseCase`). Never for a request. */
  findMessagesForRelay(
    accountId: string,
    deviceId: string,
    ids: string[],
  ): Promise<ChatMessage[]>;
  /** Newest first. */
  listMessages(
    accountId: string,
    deviceId: string,
    filter: ListMessagesFilter,
  ): Promise<ChatMessage[]>;
  /**
   * "Delete for me" (D9): the message keeps its place in the chat without what
   * it said, and its file goes (the daily task `deletedFiles` deletes it). Only in Pingo: the
   * other person still has it.
   */
  deleteForMe(
    accountId: string,
    deviceId: string,
    id: string,
    now: Date,
  ): Promise<"deleted" | "already" | "missing">;
  /**
   * Marks as read, at `now`, every inbound message of the chat that is not
   * read yet, in one transaction (the trigger recounts `unread_count`).
   * Pingo's read state: no provider is asked. Returns how many.
   */
  markChatRead(
    accountId: string,
    deviceId: string,
    chatId: string,
    now: Date,
  ): Promise<number>;
  /** Not the deleted ones, whose words are gone. */
  searchMessages(
    accountId: string,
    filter: SearchMessagesFilter,
  ): Promise<ChatMessage[]>;
  /**
   * Gives a live chat of the account to the user, to an agent or to nobody
   * (`null`). It writes, tells the dashboard (`chat.updated`) and logs the
   * event, only when that changes who the chat is with. A user is checked to be the account's
   * here; an agent is the caller's to check (the database only refuses one of
   * another account).
   */
  setAssignee(
    accountId: string,
    chatId: string,
    assignee: AssigneeTarget,
    origin: ChangeOrigin,
  ): Promise<SetAssigneeResult>;
  /**
   * An agent is about to write in the chat: one with nobody becomes its own,
   * decided under the lock of the chat, so two agents never both take it.
   * Nothing changes in any other case.
   */
  claimChatForAgent(
    accountId: string,
    chatId: string,
    agentId: string,
  ): Promise<ChatClaim>;
  /** Every live chat of the agent is left with nobody, each with its event.
   *  Returns how many. */
  releaseAgentChats(
    accountId: string,
    agentId: string,
    origin: ChangeOrigin,
  ): Promise<number>;
  /** How many live chats each agent of the account has; one with none is
   *  absent. */
  countChatsByAgent(accountId: string): Promise<Map<string, number>>;

  /**
   * The time to the first answer, in the chats with a person (no group, no
   * deleted chat). A wait begins at the first message a person sends after
   * one of ours, or with none before it in the period, and ends at our next
   * message, sent by anyone (dashboard, agent, phone) and not failed. A
   * reaction, a system notice and a comment or a mention of a post neither
   * wait nor answer. Only what was stored since `from` is read: a wait that
   * began before the period counts from its first message inside it.
   */
  responseTimes(
    accountId: string,
    query: ReportPeriod & { deviceId?: string | undefined },
  ): Promise<ResponseTimes>;
  /** The live chats where a person waits for an answer (`chat.waiting_since`,
   *  as the "waiting" tab of the inbox), the longest wait first. */
  listUnanswered(
    accountId: string,
    filter: UnansweredFilter,
  ): Promise<UnansweredChats>;
  /** Chats and messages per device and day, in live chats: no reaction, no
   *  system notice, no send that failed. By day, then by device. */
  dailyActivity(
    accountId: string,
    query: DailyActivityQuery,
  ): Promise<DailyActivity[]>;

  // ── System-triggered (no tenant scope; never reachable from a request) ───
  /** Empties `raw` of the messages of every account created before `before`
   *  whose file is already settled (stored, gone, or never kept), or that have
   *  none (P15). The connector can no longer quote them nor answer a retry.
   *  Empties what a send sent too (`outgoing`), once it is settled: it cannot
   *  be sent again from then on. Returns how many. */
  clearRawInternal(before: Date): Promise<number>;
  /** The chat and its inbound messages that one mark read: `read_at` is
   *  exactly `readAt` (at most `limit`, the newest first, only those with a
   *  provider id). Null when the chat is gone or none is left. */
  readReceiptTargetInternal(
    chatId: string,
    readAt: Date,
    limit: number,
  ): Promise<(ReadReceiptTarget & { deviceType: DeviceType }) | null>;
}
