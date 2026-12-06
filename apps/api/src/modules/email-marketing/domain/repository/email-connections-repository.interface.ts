import type { EmailConnectionStatus } from "@pingo/shared-types";
import type { EmailConnection } from "../entity/email-connection.entity";

export interface SaveEmailConnectionData {
  apiKey: string;
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
  domain: string;
  providerDomainId: string;
  /** The plan's daily quota. A new connection sends that many a day; a
   *  replaced key keeps the user's limit, lowered to it when above. */
  planDailyLimit: number;
}

export interface EmailSenderChanges {
  fromName?: string;
  fromEmail?: string;
  replyTo?: string | null;
  /** With a new `fromEmail`: its domain, checked again. */
  domain?: string;
  providerDomainId?: string;
  /** Already checked against the plan's quota; still lowered to it. */
  dailyLimit?: number;
}

/** What a check of the key found. */
export interface EmailConnectionCheck {
  /** ACTIVE also ends a pause, a day without quota and a back-off. */
  status?: EmailConnectionStatus;
  /** Only when the key was taken: the plan's daily quota. The user's limit
   *  is lowered to it when above. */
  planDailyLimit?: number;
  /** Whether the sender's domain can still send: `true` stamps
   *  `domain_verified_at` now, `false` clears it. */
  domainVerified?: boolean;
}

/** The webhook as MillionSend registered it (its secret is sealed by the
 *  repository), or why a new one could not be (`EmailWebhookProblem`, and
 *  `:<MillionSend's name>` for `provider_rejected`): then the webhook there
 *  is, and its secret, stay. */
export type EmailWebhookRegistration =
  { id: string; secret: string; at: Date } | { problem: string };

/** Who a delivery of the webhook is for, and the secret it is signed with
 *  (`null` when none is registered, or it no longer opens). */
export interface EmailWebhookReceiver {
  accountId: string;
  secret: string | null;
}

/** One connection per account. The key is sealed for its account and opened
 *  only by `findWithKey`. */
export interface IEmailConnectionsRepository {
  find(accountId: string): Promise<EmailConnection | null>;
  /** `apiKey` is `null` when the stored key cannot be opened any more (the
   *  server's key changed). */
  findWithKey(
    accountId: string,
  ): Promise<{ connection: EmailConnection; apiKey: string | null } | null>;
  /** Creates the account's connection, or replaces its key and sender; the
   *  domain is verified now and the status ACTIVE. */
  save(
    accountId: string,
    data: SaveEmailConnectionData,
  ): Promise<EmailConnection>;
  updateSender(
    accountId: string,
    changes: EmailSenderChanges,
  ): Promise<EmailConnection | null>;
  /** A taken key also marks the domain verified now. */
  recordCheck(
    accountId: string,
    check: EmailConnectionCheck,
  ): Promise<EmailConnection | null>;
  /** Erases the row, key included. */
  delete(accountId: string): Promise<boolean>;
  recordWebhook(
    accountId: string,
    registration: EmailWebhookRegistration,
  ): Promise<EmailConnection | null>;

  // System-triggered: the `email-sends` loop, for the account whose
  // campaigns it is sending. Never reachable from a request.
  findWithKeyInternal(
    accountId: string,
  ): Promise<{ connection: EmailConnection; apiKey: string | null } | null>;
  /** MillionSend refused the key (INVALID) or the account's sends (PAUSED,
   *  with its error name). */
  markRefusedInternal(
    accountId: string,
    status: "INVALID" | "PAUSED",
    reason: string | null,
  ): Promise<void>;
  /** MillionSend said the day's quota is over: nothing is sent before
   *  `until`. */
  pauseQuotaInternal(accountId: string, until: Date): Promise<void>;
  /** MillionSend did not answer: the account's sends wait until `until`. */
  backOffInternal(accountId: string, until: Date): Promise<void>;
  /** System-triggered: a delivery of the webhook, by the connection id of
   *  its URL, before its signature is checked. */
  findWebhookReceiverInternal(
    connectionId: string,
  ): Promise<EmailWebhookReceiver | null>;
}
