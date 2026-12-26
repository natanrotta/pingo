import type { AccountEventType, DeviceType } from "@pingo/shared-types";
import type { AccountEventRecord } from "../value-object/event-message";

export interface EventFeedFilter {
  /** Only what comes after this position; without it, the newest ones. */
  after?: number | undefined;
  types: readonly AccountEventType[];
  /** The chats of the other channels are left out. */
  channels: readonly DeviceType[];
  contactId?: string | undefined;
  dealId?: string | undefined;
  batchId?: string | undefined;
  limit: number;
}

/** The account's log as it leaves Pingo, in the order of its positions. */
export interface IAccountEventFeedRepository {
  /** The oldest first, whichever end it was read from. A contact is also the
   *  ones merged into it. */
  list(
    accountId: string,
    filter: EventFeedFilter,
  ): Promise<(AccountEventRecord & { seq: number })[]>;
  /** These, in the order of their positions. */
  findByIds(
    accountId: string,
    ids: string[],
  ): Promise<(AccountEventRecord & { seq: number })[]>;
  /** The position of the newest one; 0 when there is none. */
  lastSeq(accountId: string): Promise<number>;
  // ── System-triggered (never reachable from a request) ──────────────────
  /** What has no position yet, in the order it was written. */
  listUnnumbered(
    accountId: string,
    limit: number,
  ): Promise<AccountEventRecord[]>;
  /** Deletes what is told and not kept (`MESSAGE_EVENT_TYPES` and
   *  `EMAIL_EVENT_TYPES`), of every
   *  account, written before this. */
  purgeMessages(before: Date): Promise<number>;
}
