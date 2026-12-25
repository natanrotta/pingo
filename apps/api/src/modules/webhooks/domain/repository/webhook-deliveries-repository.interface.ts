import type { DeviceWebhooks } from "@pingo/shared-types";
import {
  type DeliveredEvent,
  WebhookDelivery,
} from "../entity/webhook-delivery.entity";
import type { WebhookEvent } from "../entity/webhook-event";
import type {
  AccountWebhookWork,
  AgentWork,
  AnyDeliveryWork,
  DeliveryWork,
  EventWork,
} from "../value-object/delivery-work";

export interface NewDelivery {
  hook: keyof DeviceWebhooks;
  event: WebhookEvent;
  /** Held back until then, so a short drop can still be cancelled. */
  notBefore: Date;
}

export interface FanOut {
  deviceId: string;
  /** The position the events were read from. */
  fromSeq: number;
  /** The position after them. */
  toSeq: number;
  deliveries: NewDelivery[];
  /** The session came back: drop a `device.disconnected` still held back, in
   *  this batch or a previous one, with a lower seq than this. */
  cancelDisconnectsBefore: number | null;
}

export interface PendingTarget<Work extends AnyDeliveryWork = DeliveryWork> {
  target: Work;
  dueAt: Date;
}

/** One body for an agent. Queued twice with one `eventId`, it goes once. */
export interface NewAgentDelivery {
  work: AgentWork;
  event: DeliveredEvent;
  eventType: string;
}

/** The outbound webhooks: a table that the delivery jobs work through. */
export interface IWebhookDeliveriesRepository {
  // ── Tenant-scoped ───────────────────────────────────────────────────────
  /** Deliveries that ran out of attempts, newest first. */
  listDead(
    accountId: string,
    deviceId: string,
    limit: number,
  ): Promise<WebhookDelivery<DeliveryWork>[]>;
  /** Queues a dead delivery again; null when there is none. */
  resend(
    accountId: string,
    deviceId: string,
    id: string,
  ): Promise<DeliveryWork | null>;
  /** The same two, for a webhook of the account. */
  listDeadOfWebhook(
    work: AccountWebhookWork,
    limit: number,
  ): Promise<WebhookDelivery<AccountWebhookWork>[]>;
  /** This one, or every one; how many were queued again. */
  resendOfWebhook(work: AccountWebhookWork, id?: string): Promise<number>;

  // ── System-triggered (no tenant scope; never reachable from a request) ───
  /** How far the fan-out of a device got; null when it has no events. */
  findStream(
    deviceId: string,
  ): Promise<{ relayedSeq: number; lastSeq: number } | null>;
  /** Devices with events not relayed yet: what the jobs must cover after a
   *  time nobody listened (a start, a lost connection). */
  pendingStreams(limit: number): Promise<string[]>;
  /**
   * Creates the deliveries and moves the position, in one transaction, only if
   * the position is still `fromSeq`. That makes the fan-out exactly-once, even
   * with several API processes. Returns false when another one got there first.
   */
  fanOut(batch: FanOut): Promise<boolean>;
  /**
   * Takes the oldest pending delivery of a line, if it is due, counting the
   * attempt now and hiding it until `leaseUntil`. If the process dies, it comes
   * back after the lease. The ones after it wait, so each line gets its events in
   * order.
   */
  claimNext<Work extends AnyDeliveryWork>(
    target: Work,
    leaseUntil: Date,
  ): Promise<WebhookDelivery<Work> | null>;
  /** When the oldest pending one can be tried; null when there is none. */
  nextAttemptAt(target: AnyDeliveryWork): Promise<Date | null>;
  /** Every URL with a pending delivery (of the device, when given), with
   *  when its oldest one is due: what the jobs must cover after a time nobody
   *  listened, or after a relay that failed. */
  pendingTargets(limit: number, deviceId?: string): Promise<PendingTarget[]>;
  /** The same for the webhooks of the accounts and for the agents. */
  pendingLines(
    limit: number,
    accountId?: string,
  ): Promise<PendingTarget<EventWork>[]>;
  addForAgent(delivery: NewAgentDelivery): Promise<void>;
  markDelivered(id: string, statusCode: number): Promise<void>;
  /** `retryAt: null` gives up and keeps it as dead. */
  markFailed(
    id: string,
    failure: { statusCode: number | null; error: string; retryAt: Date | null },
  ): Promise<void>;
  purge(before: Date): Promise<number>;
}
