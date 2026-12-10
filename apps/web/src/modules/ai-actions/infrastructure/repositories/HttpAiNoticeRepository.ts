import { httpClient } from "@/core/http/httpClient";
import type { AiNoticeRepository } from "@/modules/ai-actions/domain/repositories/AiNoticeRepository";
import type {
  AiNoticePreview,
  AiNoticePreviewInput,
  AiNoticeSettings,
  AiNotifierQr,
  UpdateAiNoticeSettingsInput,
} from "@/modules/ai-actions/domain/entities/AiNotice";

const BASE = "/ai/notifications";

export class HttpAiNoticeRepository implements AiNoticeRepository {
  get(signal?: AbortSignal): Promise<AiNoticeSettings> {
    return httpClient.get<never, AiNoticeSettings>(BASE, { signal });
  }

  update(input: UpdateAiNoticeSettingsInput): Promise<AiNoticeSettings> {
    return httpClient.patch<never, AiNoticeSettings>(BASE, input);
  }

  connectNotifier(): Promise<AiNoticeSettings> {
    return httpClient.post<never, AiNoticeSettings>(`${BASE}/notifier/connect`);
  }

  getNotifierQr(signal?: AbortSignal): Promise<AiNotifierQr> {
    return httpClient.get<never, AiNotifierQr>(`${BASE}/notifier/qr`, {
      signal,
    });
  }

  removeNotifier(): Promise<AiNoticeSettings> {
    return httpClient.delete<never, AiNoticeSettings>(`${BASE}/notifier`);
  }

  sendCode(phone: string): Promise<AiNoticeSettings> {
    return httpClient.post<never, AiNoticeSettings>(`${BASE}/phone/code`, {
      phone,
    });
  }

  confirmCode(code: string): Promise<AiNoticeSettings> {
    return httpClient.post<never, AiNoticeSettings>(`${BASE}/phone/confirm`, {
      code,
    });
  }

  preview(
    input: AiNoticePreviewInput,
    signal?: AbortSignal,
  ): Promise<AiNoticePreview> {
    return httpClient.post<never, AiNoticePreview>(`${BASE}/preview`, input, {
      signal,
    });
  }
}
