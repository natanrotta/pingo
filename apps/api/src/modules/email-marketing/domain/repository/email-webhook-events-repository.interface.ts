import type { EmailWebhookChange } from "../value-object/email-webhook-change";

/** How a verified delivery ended. `unknown_email`: no recipient has its
 *  e-mail id (yet), and nothing was recorded. `ignored`: recorded as seen,
 *  about an e-mail no recipient has (`recordUnknown`). */
export type EmailWebhookOutcome =
  "applied" | "duplicate" | "unknown_email" | "ignored";

export interface EmailWebhookDelivery {
  accountId: string;
  /** Its `webhook-id`: the same one twice is applied once. */
  webhookId: string;
  type: string;
  receivedAt: Date;
  change: EmailWebhookChange;
  /** Record a delivery whose e-mail no recipient has (a test send, or an
   *  e-mail of another app of the team); `false` leaves it unrecorded, for
   *  MillionSend to deliver again (Pingo may not have saved the id yet). */
  recordUnknown: boolean;
}

/**
 * MillionSend's webhook deliveries, applied once each. System-triggered: the
 * account comes from the connection of the URL, whose secret verified it.
 */
export interface IEmailWebhookEventsRepository {
  /**
   * Stamps the connection's `last_event_at` (every verified delivery), then,
   * in one transaction, records the delivery's id (a duplicate stops there)
   * and applies its change with
   * guarded updates (a date is set once, a status only goes up, and the
   * suppression list keeps its first reason). A failure undoes all of it,
   * so MillionSend's next attempt applies it again.
   */
  applyInternal(delivery: EmailWebhookDelivery): Promise<EmailWebhookOutcome>;
  /** Deletes the deliveries received before `before`. How many. */
  /** Tells the account's log of a click, once. One taken back meanwhile, or
   *  of an e-mail that is not a campaign's, tells nothing. */
  tellClickInternal(
    accountId: string,
    emailId: string,
    at: Date,
  ): Promise<void>;
  purge(before: Date): Promise<number>;
}
