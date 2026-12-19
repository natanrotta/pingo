import type { ScheduledMessage } from "@modules/conversations/domain/entity/scheduled-message.entity";

export interface CreateScheduledMessageData {
  accountId: string;
  chatId: string;
  deviceId: string;
  createdByUserId: string;
  body: string;
  scheduledAt: Date;
}

/** Absent leaves the field as it is. */
export interface UpdateScheduledMessageData {
  body?: string | undefined;
  scheduledAt?: Date | undefined;
}

/** `not_editable`: it is no longer SCHEDULED or FAILED, or it is being sent.
 *  `limit_reached`: the chat already has its most waiting ones. */
export type UpdateScheduledMessageResult =
  ScheduledMessage | "not_found" | "not_editable" | "limit_reached";

/** What the job found when it asked for a message: it is the job's to send,
 *  another job is sending it until `busyUntil`, or there is nothing to do
 *  (`null`: gone, moved to another time, sent, failed or canceled). */
export type ScheduledMessageClaim =
  { message: ScheduledMessage } | { busyUntil: Date } | null;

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
   *  when it did not (the use case reads why). */
  cancel(accountId: string, id: string, now: Date): Promise<boolean>;

  // ── System-triggered (the `scheduled-message-send` job): keyed by the id
  //    the job carries, never reachable from a request ─────────────────────

  /** Takes the message for the job of `scheduledAt`: only while it is
   *  SCHEDULED for exactly that time and no other job holds it (a lease of
   *  `SCHEDULED_MESSAGE_LEASE_MS`, in one conditional UPDATE). */
  claimDueInternal(
    id: string,
    scheduledAt: Date,
    now: Date,
  ): Promise<ScheduledMessageClaim>;
  /** What became of a claimed message. Nothing changes when it is no longer
   *  claimed. */
  settleInternal(id: string, outcome: ScheduledMessageOutcome): Promise<void>;
  /** A bounded page of waiting messages for catch-up at boot. */
  pendingInternal(
    limit: number,
    after?: { id: string; scheduledAt: Date },
  ): Promise<{ accountId: string; id: string; scheduledAt: Date }[]>;
}
