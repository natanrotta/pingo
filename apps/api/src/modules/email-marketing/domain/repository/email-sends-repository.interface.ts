import type {
  EmailCampaignPauseReason,
  EmailSkipReason,
} from "@pingo/shared-types";
import type { EmailCampaignCopy } from "../entity/email-campaign.entity";

/** A SENDING campaign, as the loop sends it. */
export interface SendingCampaign {
  id: string;
  name: string;
  copy: EmailCampaignCopy;
}

/** A recipient the loop may send to. */
export interface SendCandidate {
  id: string;
  campaignId: string;
  contactId: string;
}

/** How a send ended for its recipient. */
export type SendSettlement =
  | { status: "SENT"; providerEmailId: string; email: string; at: Date }
  | { status: "SKIPPED"; error: EmailSkipReason }
  | { status: "SUPPRESSED" | "FAILED"; error: string }
  /** Nothing left: back in the queue. */
  | { status: "QUEUED" };

/** An account whose SENDING campaigns cannot be sent: no connection, or one
 *  MillionSend refused. */
export interface StrandedAccount {
  accountId: string;
  reason: Extract<
    EmailCampaignPauseReason,
    "disconnected" | "connection_invalid" | "connection_paused"
  >;
}

/** Who an unsubscribe link names. */
export interface UnsubscribeTarget {
  accountId: string;
  contactId: string;
  /** The address the e-mail went to: the one suppressed. */
  email: string;
  /** The sender's name of the account (`null` once disconnected). */
  fromName: string | null;
}

/**
 * System-triggered: the `email-sends` and `email-schedule-promote` loops, and
 * a signed unsubscribe link. No method is reachable from a session; the
 * account comes from the rows found, and every method keyed by it stays
 * inside that account.
 */
export interface IEmailSendsRepository {
  /** SCHEDULED campaigns due at `now` become SENDING (`started_at = now`),
   *  claimed with SKIP LOCKED. How many. */
  promoteDueInternal(now: Date, limit: number): Promise<number>;
  /** Accounts that can send now, the one served longest ago first: a SENDING
   *  campaign, an ACTIVE connection with no quota pause or back-off running
   *  and no live lease, and Pingo's own count of the UTC day (from
   *  `dayStart`) below the daily limit. */
  accountsReadyInternal(
    now: Date,
    dayStart: Date,
    limit: number,
  ): Promise<string[]>;
  /** Accounts with SENDING campaigns and no ACTIVE connection. */
  accountsStrandedInternal(limit: number): Promise<StrandedAccount[]>;
  /**
   * Runs `run` holding the account's lease: a claim written on the
   * connection row until `leaseMs` from now (it also stamps
   * `last_served_at`), released after `run`; a dead process's lease runs
   * out. `acquired: false` when another process holds a live one. No
   * database connection or transaction is held while `run` waits on the
   * network.
   */
  withAccountLeaseInternal<T>(
    accountId: string,
    leaseMs: number,
    run: () => Promise<T>,
  ): Promise<{ acquired: true; value: T } | { acquired: false }>;
  sendingCampaignsInternal(accountId: string): Promise<SendingCampaign[]>;
  /** E-mails the account's campaigns sent since `since`, the ones in flight
   *  since then included. */
  countSentSinceInternal(accountId: string, since: Date): Promise<number>;
  /** Up to `limit` recipients of the SENDING campaigns: the ones a dead or
   *  interrupted round left SENDING first, then the queue in turns, one of
   *  each campaign (the oldest started first). */
  claimableInternal(accountId: string, limit: number): Promise<SendCandidate[]>;
  /** QUEUED (or left SENDING) → SENDING while its campaign is SENDING, one
   *  more attempt; false otherwise. */
  markSendingInternal(accountId: string, recipientId: string): Promise<boolean>;
  /** A send that may have left (5xx, timeout): it stays SENDING, to go again
   *  with the same key, and the attempt does not count. */
  leaveInFlightInternal(accountId: string, recipientId: string): Promise<void>;
  /** Only a recipient still QUEUED or SENDING (a cancel settled the rest);
   *  SENT is written in any case: it is what happened. */
  settleInternal(
    accountId: string,
    recipientId: string,
    settlement: SendSettlement,
  ): Promise<void>;
  /** The account's SENDING campaigns become PAUSED with `reason`. */
  pauseSendingInternal(
    accountId: string,
    reason: EmailCampaignPauseReason,
  ): Promise<number>;
  /** The account's SENDING campaigns with nothing left become COMPLETED. */
  completeFinishedInternal(accountId: string, now: Date): Promise<number>;
  /** Who the recipient of a verified unsubscribe link is. */
  unsubscribeTargetInternal(
    recipientId: string,
  ): Promise<UnsubscribeTarget | null>;
  /** Stamps the recipient's `unsubscribed_at` (the first time stays). */
  markUnsubscribedInternal(
    accountId: string,
    recipientId: string,
    at: Date,
  ): Promise<void>;
}
