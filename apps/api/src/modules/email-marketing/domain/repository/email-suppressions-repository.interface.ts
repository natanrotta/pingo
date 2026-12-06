/** Why an address is suppressed: its unsubscribe link, or MillionSend's
 *  webhook (a hard bounce, a spam complaint, its own suppression list). */
export type EmailSuppressionReason =
  "unsubscribed" | "bounced" | "complained" | "suppressed";

/**
 * The account's suppression list: addresses (lower case) its campaigns never
 * e-mail again, whatever contact holds them. The one source of truth of an
 * opt-out: it survives the contact being deleted and created again.
 */
export interface IEmailSuppressionsRepository {
  /** Which of `emails` (any case) the account suppresses, in lower case. */
  findSuppressed(accountId: string, emails: string[]): Promise<Set<string>>;
  /** System-triggered (a signed unsubscribe link). The first time stays. */
  suppressInternal(
    accountId: string,
    email: string,
    reason: EmailSuppressionReason,
    sourceRecipientId: string | null,
  ): Promise<void>;
}
