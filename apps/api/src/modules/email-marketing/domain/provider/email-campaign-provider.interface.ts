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
}

/**
 * The service that sends the account's e-mails, with the account's own key.
 * It throws `EMAIL_PROVIDER_KEY_INVALID` (422) when the key is refused,
 * `EMAIL_PROVIDER_UNAVAILABLE` (503) when it does not answer and
 * `EMAIL_PROVIDER_REJECTED` (422) when it refuses an e-mail. The key is never
 * part of an error or a log.
 */
export interface IEmailCampaignProvider {
  checkAccount(apiKey: string): Promise<ProviderAccount>;
  /** The provider's id of the e-mail. */
  send(apiKey: string, email: OutgoingEmail): Promise<{ id: string }>;
}
