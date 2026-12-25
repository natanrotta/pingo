export interface ActionWebhookMessage {
  accountId: string;
  agentId: string;
  /** The action it is about: what waits on one action goes in order, and its
   *  history says whether it went. */
  actionId: string;
  /** `eventId` names the delivery: the same one on every attempt. */
  event: { eventId: string; type: string } & Record<string, unknown>;
}

/**
 * What is owed to an agent's own URL. It is saved, then signed and POSTed as
 * the devices' webhooks are (HMAC, no internal address, no redirect), again
 * until it is accepted or given up.
 */
export interface IAgentWebhookOutbox {
  /** Queued twice with one `eventId`, it goes once. */
  add(message: ActionWebhookMessage): Promise<void>;
}
