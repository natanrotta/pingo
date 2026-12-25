import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";
import type { ScheduledMessage } from "@modules/conversations/domain/entity/scheduled-message.entity";

export interface CreateScheduledMessageData {
  accountId: string;
  chatId: string;
  deviceId: string;
  author: NonNullable<AssigneeTarget>;
  /** The agent's action it is part of. */
  aiActionId?: string | undefined;
  body: string;
  scheduledAt: Date;
  cancelOnReply: boolean;
}

/** Absent leaves the field as it is. */
export interface UpdateScheduledMessageData {
  body?: string | undefined;
  scheduledAt?: Date | undefined;
  cancelOnReply?: boolean | undefined;
}

/** `not_editable`: it is no longer SCHEDULED or FAILED, or it is being sent.
 *  `limit_reached`: the chat already has its most waiting ones. */
export type UpdateScheduledMessageResult =
  ScheduledMessage | "not_found" | "not_editable" | "limit_reached";

/** What the job found when it asked for a message: it is the job's to send,
 *  another job is sending it until `busyUntil`, it cannot go and is FAILED now
 *  (`refused`, an `ErrorCode`), or there is nothing to do (`null`: gone, moved
 *  to another time, sent, failed or canceled). */
export type ScheduledMessageClaim =
  | { message: ScheduledMessage }
  | { busyUntil: Date }
  | { refused: string }
  | null;

export type ScheduledMessageOutcome =
  | { status: "SENT"; messageId: string }
  | { status: "FAILED"; error: string }
  | { status: "CANCELED" };

export interface IScheduledMessagesRepository {
  // ── Tenant-scoped (request-driven): accountId first ──────────────────

  /** Saves it SCHEDULED, unless the chat already has `maxPerChat` waiting
   *  (`null`): counted and inserted under one lock of the chat's schedule,
   *  so two requests never pass the cap together. */
  create(
    data: CreateScheduledMessageData,
    maxPerChat: number,
  ): Promise<ScheduledMessage | null>;
  findById(accountId: string, id: string): Promise<ScheduledMessage | null>;
  /** The SCHEDULED and FAILED ones of a chat, the earliest first. */
  listOpenByChat(
    accountId: string,
    chatId: string,
  ): Promise<ScheduledMessage[]>;
  /** What waits of an agent, in every chat, the earliest first. */
  listWaitingByAgent(
    accountId: string,
    agentId: string,
    limit: number,
  ): Promise<ScheduledMessage[]>;
  /** Changes one that is SCHEDULED or FAILED and that no job is sending; it
   *  is SCHEDULED afterwards, with no error. The cap counts as in `create`. */
  update(
    accountId: string,
    id: string,
    data: UpdateScheduledMessageData,
    maxPerChat: number,
    now: Date,
  ): Promise<UpdateScheduledMessageResult>;
  /** SCHEDULED or FAILED becomes CANCELED, unless a job is sending it. False
   *  when it did not (the use case reads why). One that waited is told as
   *  canceled by `origin`; `null` when nobody has to hear of it. */
  cancel(
    accountId: string,
    id: string,
    now: Date,
    origin: ChangeOrigin | null,
  ): Promise<boolean>;

  // ── System-triggered (the `scheduled-message-send` job): keyed by the id
  //    the job carries, never reachable from a request ─────────────────────

  /** Takes the message for the job of `scheduledAt`: only while it is
   *  SCHEDULED for exactly that time and no other job holds it (a lease of
   *  `SCHEDULED_MESSAGE_LEASE_MS`, in one conditional UPDATE). One whose
   *  member left, or whose modules are off, fails here and is told: turning a
   *  module back on sends nothing that fell due meanwhile. */
  claimDueInternal(
    id: string,
    scheduledAt: Date,
    now: Date,
  ): Promise<ScheduledMessageClaim>;
  /** What became of a claimed message, and its event. Nothing changes when it is no longer
   *  claimed. */
  settleInternal(id: string, outcome: ScheduledMessageOutcome): Promise<void>;
  /** A bounded page of waiting messages for catch-up at boot. */
  pendingInternal(
    limit: number,
    after?: { id: string; scheduledAt: Date },
  ): Promise<{ accountId: string; id: string; scheduledAt: Date }[]>;
}
