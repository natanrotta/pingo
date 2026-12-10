export interface ActionWebhookRequest {
  url: string;
  /** The agent's own secret, which signs the body. */
  secret: string;
  /** `eventId` names the delivery: the same one on every attempt. */
  event: { eventId: string } & Record<string, unknown>;
}

export type ActionWebhookResult =
  { ok: true } | { ok: false; retryable: boolean; error: string };

/**
 * Signs and POSTs an agent's `action.decided` once, as the devices' webhooks
 * are (HMAC, no internal address, no redirect). It never throws.
 */
export interface IActionWebhookSender {
  send(request: ActionWebhookRequest): Promise<ActionWebhookResult>;
}
