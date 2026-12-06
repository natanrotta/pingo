import { isPublicHttpsUrl } from "@core/config/schema/core.schema";
import type { IEmailWebhookEndpoint } from "@modules/email-marketing/domain/provider/email-webhook-endpoint.interface";

/** Where `app.ts` mounts the webhook's route. */
export const EMAIL_WEBHOOK_PATH = "/api/webhooks/millionsend";

/**
 * `<API_PUBLIC_URL>/api/webhooks/millionsend/<connection id>`. The path
 * names the connection only: the secret never leaves the server. MillionSend
 * cannot reach localhost or plain http, so locally (without a tunnel) there
 * is no URL and nothing is registered.
 */
export class PublicEmailWebhookEndpoint implements IEmailWebhookEndpoint {
  constructor(private readonly apiPublicUrl: string) {}

  urlFor(connectionId: string): string | null {
    if (!isPublicHttpsUrl(this.apiPublicUrl)) return null;
    const base = this.apiPublicUrl.replace(/\/+$/, "");
    return `${base}${EMAIL_WEBHOOK_PATH}/${encodeURIComponent(connectionId)}`;
  }
}
