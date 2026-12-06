import type { EmailConnectionStatus } from "@pingo/shared-types";
import type { EmailConnection } from "../entity/email-connection.entity";

export interface SaveEmailConnectionData {
  apiKey: string;
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
  domain: string;
  providerDomainId: string;
  dailyLimit: number;
}

export interface EmailSenderChanges {
  fromName?: string;
  fromEmail?: string;
  replyTo?: string | null;
  /** With a new `fromEmail`: its domain, checked again. */
  domain?: string;
  providerDomainId?: string;
}

/** What a check of the key found. */
export interface EmailConnectionCheck {
  /** ACTIVE also ends a pause, a day without quota and a back-off. */
  status?: EmailConnectionStatus;
  /** Only when the key was taken. */
  dailyLimit?: number;
  /** Whether the sender's domain can still send: `true` stamps
   *  `domain_verified_at` now, `false` clears it. */
  domainVerified?: boolean;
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
}
