import type {
  EmailConnection,
  EmailConnectionCheck,
  EmailTracking,
  SaveEmailConnectionInput,
  UpdateEmailSenderInput,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";

export interface EmailConnectionRepository {
  /** `null` while the account is not connected. */
  get(signal?: AbortSignal): Promise<EmailConnection | null>;
  /** Connects, or replaces the key: MillionSend checks it first. */
  save(input: SaveEmailConnectionInput): Promise<EmailConnection>;
  updateSender(input: UpdateEmailSenderInput): Promise<EmailConnection>;
  test(): Promise<EmailConnectionCheck>;
  /** "Registrar de novo": a new webhook at MillionSend, with a new secret. */
  registerWebhook(): Promise<EmailConnection>;
  /** The sending domain's open and click tracking, read from MillionSend. */
  tracking(signal?: AbortSignal): Promise<EmailTracking>;
  /** Turns both on, on the `links` subdomain: the CNAME to create follows. */
  enableTracking(): Promise<EmailTracking>;
  /** Erases the key for good. */
  disconnect(): Promise<void>;
}
