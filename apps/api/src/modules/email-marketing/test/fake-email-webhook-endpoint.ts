import type { IEmailWebhookEndpoint } from "@modules/email-marketing/domain/provider/email-webhook-endpoint.interface";

/** The webhook URL for specs: a public one, or none (`usable = false`). */
export class FakeEmailWebhookEndpoint implements IEmailWebhookEndpoint {
  usable = true;

  urlFor(connectionId: string): string | null {
    return this.usable
      ? `https://api.pingo.test/api/webhooks/millionsend/${connectionId}`
      : null;
  }
}
