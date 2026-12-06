import type { DeliveryWork } from "../value-object/delivery-work";

/**
 * Asks for the work of the webhooks: a new event asks for its device's relay,
 * a new delivery for its URL's. Asking twice is harmless: one job waits per
 * device (or URL), and a job reads the tables before it acts.
 */
export interface IWebhookQueue {
  /** The device's new events become deliveries, at `runAt` (default now). */
  relay(deviceId: string, runAt?: Date): Promise<void>;
  /** The URL's due deliveries go out, in order, at `runAt` (default now). */
  deliver(target: DeliveryWork, runAt?: Date): Promise<void>;
}
