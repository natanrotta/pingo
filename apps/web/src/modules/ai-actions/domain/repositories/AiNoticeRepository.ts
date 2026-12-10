import type {
  AiNoticePreview,
  AiNoticePreviewInput,
  AiNoticeSettings,
  AiNotifierQr,
  UpdateAiNoticeSettingsInput,
} from "@/modules/ai-actions/domain/entities/AiNotice";

/** Every change answers the settings as they are after it. */
export interface AiNoticeRepository {
  get(signal?: AbortSignal): Promise<AiNoticeSettings>;
  /** `null` in the message or in a word restores the default. */
  update(input: UpdateAiNoticeSettingsInput): Promise<AiNoticeSettings>;
  /** Creates the notifier when there is none and starts its pairing. */
  connectNotifier(): Promise<AiNoticeSettings>;
  getNotifierQr(signal?: AbortSignal): Promise<AiNotifierQr>;
  /** Unlinks the notifier and removes it. */
  removeNotifier(): Promise<AiNoticeSettings>;
  /** Sends the code to the number, through the notifier. */
  sendCode(phone: string): Promise<AiNoticeSettings>;
  /** The number becomes the user's only once its code is confirmed. */
  confirmCode(code: string): Promise<AiNoticeSettings>;
  /** The message as it would arrive, with an example request. */
  preview(
    input: AiNoticePreviewInput,
    signal?: AbortSignal,
  ): Promise<AiNoticePreview>;
}
