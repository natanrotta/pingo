/**
 * The WhatsApp notices of Ações da IA (Configurações › Aprovações). The wire
 * contract is declared once in `@pingo/shared-types`; these aliases only give
 * it the module's names.
 */
import type {
  AiNoticePreviewDTO,
  AiNoticePreviewRequestDTO,
  AiNoticeSettingsDTO,
  AiNotifierDTO,
  DeviceQrResponseDTO,
  UpdateAiNoticeSettingsRequestDTO,
} from "@pingo/shared-types";

export type { AiNoticeType, AiNoticeVariable } from "@pingo/shared-types";

/** The notifier, the user's number, what arrives and the approval message. */
export type AiNoticeSettings = AiNoticeSettingsDTO;
/** The WhatsApp that sends the notices: it is no device of the account. */
export type AiNotifier = AiNotifierDTO;
export type UpdateAiNoticeSettingsInput = UpdateAiNoticeSettingsRequestDTO;
export type AiNoticePreviewInput = AiNoticePreviewRequestDTO;
export type AiNoticePreview = AiNoticePreviewDTO;
/** The notifier's pairing: its status and the QR to read, while there is one. */
export type AiNotifierQr = DeviceQrResponseDTO;
