import type { WebhookDelivery } from "@modules/webhooks/domain/entity/webhook-delivery.entity";
import type {
  IWebhookSender,
  WebhookResult,
} from "@modules/webhooks/domain/provider/webhook-sender.interface";
import type { IWebhookDeliveriesRepository } from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import type { AnyDeliveryWork } from "@modules/webhooks/domain/value-object/delivery-work";
import type { AppConfig } from "@shared/provider/app-config.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Then the line goes to the end of the queue. */
const TIME_SLICE_MS = 10_000;
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;
/** Added to the request timeout, for the DNS check and the database writes. */
const LEASE_MARGIN_MS = 30_000;

/** What a receiver answers when it is not there any more. */
export const GONE = 410;
/** What it answers to a signature it does not know. A new secret is given to
 *  it a moment after the URL is saved, so it may pass. */
const NOT_SIGNED_FOR_IT = [401, 403];

export const mayBeSignedLater = (
  refusal: Extract<WebhookResult, { ok: false }>,
): boolean => NOT_SIGNED_FOR_IT.includes(refusal.statusCode ?? 0);

/** Where a delivery goes and what signs it. */
export interface Destination {
  url: string;
  secret: string;
  receiverSecret: string | null;
}

/** Why there is nowhere to send it: trying again would not help. */
export type NoDestination = "no_url" | "unreadable";

/** How a delivery ended: accepted, or given up. */
export type DeliveryOutcome =
  | { delivered: true; statusCode: number }
  | { delivered: false; statusCode: number | null; error: string };

/**
 * Sends what one line is owed, in order. At-least-once: a process that dies
 * after the POST and before saving the result sends it again, with the same
 * `eventId`. Each kind of destination says where it is and what its end means.
 */
export abstract class LineDeliverer<Work extends AnyDeliveryWork> {
  protected constructor(
    protected readonly deliveries: IWebhookDeliveriesRepository,
    private readonly sender: IWebhookSender,
    private readonly config: AppConfig,
    protected readonly logger: ILoggerProvider,
  ) {}

  /** Read at each attempt: the URL or the secret may have changed since the
   *  event. */
  protected abstract destinationOf(
    work: Work,
  ): Promise<Destination | NoDestination>;

  /** Whether a refusal may pass by itself. */
  protected mayPass(refusal: Extract<WebhookResult, { ok: false }>): boolean {
    return refusal.retryable;
  }

  protected async saveTerminal(
    delivery: WebhookDelivery<Work>,
    outcome: DeliveryOutcome,
  ): Promise<boolean> {
    return outcome.delivered
      ? this.deliveries.markDelivered(delivery, outcome.statusCode)
      : this.deliveries.markFailed(delivery, {
          statusCode: outcome.statusCode,
          error: outcome.error,
          retryAt: null,
        });
  }

  /** After the result was saved. */
  protected async settled(
    _delivery: WebhookDelivery<Work>,
    _outcome: DeliveryOutcome,
  ): Promise<void> {}

  /** When the line has to be looked at again; null when nothing is left. */
  async execute(work: Work): Promise<Date | null> {
    const lease = this.config.WEBHOOK_TIMEOUT_MS + LEASE_MARGIN_MS;
    const deadline = Date.now() + TIME_SLICE_MS;
    while (Date.now() < deadline) {
      const delivery = await this.deliveries.claimNext(
        work,
        new Date(Date.now() + lease),
        Math.min(3, this.config.WEBHOOK_MAX_ATTEMPTS),
      );
      if (!delivery) break;
      if (delivery.terminalFailure) {
        this.logger.warn(
          { ...this.trace(delivery), outcome: delivery.terminalFailure },
          "webhook reservation closed",
        );
        await this.settled(delivery, {
          delivered: false,
          error: delivery.terminalFailure,
          statusCode: null,
        });
      } else await this.deliver(delivery);
    }
    return this.deliveries.nextAttemptAt(work);
  }

  private trace(delivery: WebhookDelivery<Work>) {
    return {
      ...("deviceId" in delivery.work
        ? { deviceId: delivery.work.deviceId }
        : { accountId: delivery.work.accountId }),
      destinationId:
        "deviceId" in delivery.work
          ? delivery.work.deviceId
          : "agentId" in delivery.work
            ? delivery.work.agentId
            : delivery.work.webhookId,
      deliveryId: delivery.id,
      eventId: delivery.event?.eventId,
      claimId: delivery.claimId,
      cycle: delivery.cycle,
      attempt: delivery.attempts,
      destination:
        "deviceId" in delivery.work
          ? "device"
          : "agentId" in delivery.work
            ? "agent"
            : "account",
    };
  }

  private async deliver(delivery: WebhookDelivery<Work>): Promise<void> {
    const start = Date.now();
    const destination = await this.destinationOf(delivery.work);
    if (typeof destination === "string") {
      await this.fail(delivery, null, destination, null);
      return;
    }
    const { event } = delivery;
    if (!event) {
      await this.fail(delivery, null, "unreadable", null);
      return;
    }

    const result = await this.sender.send({
      ...destination,
      event,
      beforePost: () =>
        this.deliveries.canPost(
          delivery.work,
          delivery,
          this.config.WEBHOOK_TIMEOUT_MS,
        ),
    });
    if (!result.ok && result.error === "stale") {
      this.logger.warn(
        { ...this.trace(delivery), outcome: "stale" },
        "webhook cancelled before POST",
      );
      return;
    }
    if (result.ok) {
      const outcome = {
        delivered: true,
        statusCode: result.statusCode,
      } as const;
      const saved = await this.saveTerminal(delivery, outcome);
      this.logger.info(
        {
          ...this.trace(delivery),
          status: result.statusCode,
          durationMs: Date.now() - start,
          outcome: saved ? "accepted" : "stale",
        },
        "webhook result",
      );
      if (saved) await this.settled(delivery, outcome);
      return;
    }
    const retryAt =
      this.mayPass(result) &&
      delivery.attempts < Math.min(3, this.config.WEBHOOK_MAX_ATTEMPTS)
        ? new Date(
            Date.now() +
              this.retryDelay(delivery.attempts, result.retryAfterMs),
          )
        : null;
    const saved = await this.fail(
      delivery,
      result.statusCode,
      result.error,
      retryAt,
      Date.now() - start,
    );
    if (saved && !retryAt) {
      this.logger.warn(
        {
          ...delivery.work,
          deliveryId: delivery.id,
          type: delivery.eventType,
          status: result.statusCode,
          error: result.error,
        },
        "webhook delivery gave up",
      );
    }
  }

  private async fail(
    delivery: WebhookDelivery<Work>,
    statusCode: number | null,
    error: string,
    retryAt: Date | null,
    durationMs?: number,
  ): Promise<boolean> {
    const saved = retryAt
      ? await this.deliveries.markFailed(delivery, {
          statusCode,
          error,
          retryAt,
        })
      : await this.saveTerminal(delivery, {
          delivered: false,
          statusCode,
          error,
        });
    this.logger.info(
      {
        ...this.trace(delivery),
        status: statusCode,
        error,
        retryAt,
        durationMs,
        outcome: !saved ? "stale" : retryAt ? "retry" : "failed",
      },
      "webhook result",
    );
    if (saved && !retryAt) {
      await this.settled(delivery, {
        delivered: false,
        statusCode,
        error,
      });
    }
    return saved;
  }

  private retryDelay(attempts: number, retryAfterMs = 0): number {
    const exponent = Math.min(attempts - 1, 20);
    const base = Math.min(
      this.config.WEBHOOK_RETRY_BASE_DELAY_MS * 2 ** exponent,
      MAX_RETRY_DELAY_MS,
    );
    // Spread simultaneous failures. Bound untrusted Retry-After like our backoff.
    const delay = Math.floor(base * (0.8 + Math.random() * 0.2));
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(1, delay, retryAfterMs));
  }
}
