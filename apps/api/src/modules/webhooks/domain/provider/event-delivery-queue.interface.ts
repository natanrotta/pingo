import type { EventWork } from "../value-object/delivery-work";

/**
 * Asks for the work of the account's events: a new one asks for its account's
 * relay, a new delivery for its line's. Asking twice is harmless: one job
 * waits per account (or line), and a job reads the tables before it acts.
 */
export interface IEventDeliveryQueue {
  /** The account's new events become deliveries, at `runAt` (default now). */
  relay(accountId: string, runAt?: Date): Promise<void>;
  /** The line's due deliveries go out, in order, at `runAt` (default now). */
  deliver(work: EventWork, runAt?: Date): Promise<void>;
}
