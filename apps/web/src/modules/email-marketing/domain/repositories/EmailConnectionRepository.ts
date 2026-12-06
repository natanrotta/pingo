import type {
  EmailConnection,
  EmailConnectionCheck,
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
  /** Erases the key for good. */
  disconnect(): Promise<void>;
}
