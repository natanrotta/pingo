import { httpClient } from "@/core/http/httpClient";
import type { EmailConnectionRepository } from "@/modules/email-marketing/domain/repositories/EmailConnectionRepository";
import type {
  EmailConnection,
  EmailConnectionCheck,
  EmailTracking,
  SaveEmailConnectionInput,
  UpdateEmailSenderInput,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";

const PATH = "/email-marketing/connection";

export class HttpEmailConnectionRepository implements EmailConnectionRepository {
  get(signal?: AbortSignal): Promise<EmailConnection | null> {
    return httpClient.get<never, EmailConnection | null>(PATH, { signal });
  }

  save(input: SaveEmailConnectionInput): Promise<EmailConnection> {
    return httpClient.put<SaveEmailConnectionInput, EmailConnection>(PATH, input);
  }

  updateSender(input: UpdateEmailSenderInput): Promise<EmailConnection> {
    return httpClient.patch<UpdateEmailSenderInput, EmailConnection>(
      PATH,
      input,
    );
  }

  test(): Promise<EmailConnectionCheck> {
    return httpClient.post<never, EmailConnectionCheck>(`${PATH}/test`);
  }

  registerWebhook(): Promise<EmailConnection> {
    return httpClient.post<never, EmailConnection>(`${PATH}/webhook`);
  }

  tracking(signal?: AbortSignal): Promise<EmailTracking> {
    return httpClient.get<never, EmailTracking>(`${PATH}/tracking`, { signal });
  }

  enableTracking(): Promise<EmailTracking> {
    return httpClient.post<never, EmailTracking>(`${PATH}/tracking`);
  }

  disconnect(): Promise<void> {
    return httpClient.delete<never, void>(PATH);
  }
}
