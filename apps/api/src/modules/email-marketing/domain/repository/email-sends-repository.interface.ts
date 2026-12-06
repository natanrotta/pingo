import type {
  EmailCampaignPauseReason,
  EmailSkipReason,
} from "@pingo/shared-types";
import type { EmailCampaignCopy } from "../entity/email-campaign.entity";

/** A SENDING campaign, as the send job sends it. */
export interface SendingCampaign {
  id: string;
  name: string;
  copy: EmailCampaignCopy;
}

/** A recipient the send job may send to. */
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

/** What was left to send when the process started. */
export interface PendingSends {
  /** Accounts with SENDING campaigns. */
  accountIds: string[];
  scheduled: { campaignId: string; scheduledAt: Date }[];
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
 * System-triggered: the jobs of the sends (`email-send`, one account at a
 * time, and `email-campaign-start`), and a signed unsubscribe link. No method
 * is reachable from a session; the account comes from the rows found, and
 * every method keyed by it stays inside that account.
 */
export interface IEmailSendsRepository {
  /** The campaign becomes SENDING (`started_at = now`) if it is still
   *  SCHEDULED for `now` or before. Its account, or null when it was not. */
  startDueInternal(campaignId: string, now: Date): Promise<string | null>;
  /** The later of the account's quota pause and back-off, while one runs
   *  past `now`; null otherwise. */
  pausedUntilInternal(accountId: string, now: Date): Promise<Date | null>;
  /** Every SENDING account and SCHEDULED campaign: what the jobs must cover
   *  when the process starts. */
  pendingInternal(): Promise<PendingSends>;
  /**
   * Runs `run` holding the account's lease: a claim written on the
   * connection row until `leaseMs` from now, released after `run`; a dead process's lease runs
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
   *  interrupted turn left SENDING first, then the queue in turns, one of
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
