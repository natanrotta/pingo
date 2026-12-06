/** A domain of the key, as the provider sees it. */
export interface ProviderDomain {
  id: string;
  name: string;
  /** Verified, with sending on, and not a reply-only shared domain. */
  canSendCampaigns: boolean;
}

/** What the key may do today. */
export interface ProviderAccount {
  /** `null` when the plan does not say. */
  dailyLimit: number | null;
  sentToday: number;
  resetsAt: Date | null;
  domains: ProviderDomain[];
}

/** What the key sent today, counted by the provider (test sends and other
 *  apps of the same team included). */
export interface ProviderUsage {
  dailyLimit: number | null;
  sentToday: number;
  resetsAt: Date | null;
}

export interface OutgoingEmail {
  fromName: string;
  fromEmail: string;
  to: string;
  replyTo: string | null;
  subject: string;
  html: string;
  /** Names and values: letters, digits, `_` and `-` only. */
  tags: Record<string, string>;
  idempotencyKey: string;
  /** The person's one-click unsubscribe link: sent as `List-Unsubscribe`
   *  and `List-Unsubscribe-Post` (RFC 8058). Absent in a test send. */
  unsubscribeUrl?: string;
}

/**
 * The service that sends the account's e-mails, with the account's own key.
 * It throws `EMAIL_PROVIDER_KEY_INVALID` (422) when the key is refused,
 * `EMAIL_PROVIDER_UNAVAILABLE` (503) when it does not answer and
 * `EMAIL_PROVIDER_REJECTED` (422, `details.reason` its error name and
 * `details.status` its HTTP status) when it refuses an e-mail. The key is
 * never part of an error or a log.
 */
export interface IEmailCampaignProvider {
  checkAccount(apiKey: string): Promise<ProviderAccount>;
  usage(apiKey: string): Promise<ProviderUsage>;
  /** The provider's id of the e-mail. */
  send(apiKey: string, email: OutgoingEmail): Promise<{ id: string }>;
}
