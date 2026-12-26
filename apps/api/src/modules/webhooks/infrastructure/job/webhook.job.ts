import { recoverBoth, recoverPages } from "@shared/util/recovery";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import type { IDeviceEventsListener } from "@modules/events/domain/provider/device-events-listener.interface";
import {
  DeliverWebhooksUseCase,
  RelayEventsUseCase,
} from "@modules/webhooks/application/use-case/webhooks";
import type { IWebhookQueue } from "@modules/webhooks/domain/provider/webhook-queue.interface";
import type {
  PendingTarget,
  IWebhookDeliveriesRepository,
} from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import type { DeliveryWork } from "@modules/webhooks/domain/value-object/delivery-work";
import {
  WEBHOOK_DELIVER_QUEUE,
  WEBHOOK_RELAY_QUEUE,
  type WebhookRelayJob,
} from "@modules/webhooks/infrastructure/provider/job-webhook-queue.provider";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const WEBHOOK_SWEEP_QUEUE = "webhook-sweep";
/** URLs delivered at once by each process. Each one sends its deliveries in
 *  order, one at a time, so a slow URL holds only itself. */
export const DELIVERY_CONCURRENCY = 32;
/** Devices relayed at once by each process. */
export const RELAY_CONCURRENCY = 4;
/** Lines per recovery page. */
export const CATCH_UP_LIMIT = 10_000;

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : "unknown";

/**
 * The webhooks of the customers, driven by the events. A new event of a
 * device (Postgres tells, whoever wrote it) asks for the device's relay; the
 * relay turns the events into deliveries and asks for each URL's; a URL's job
 * sends its due deliveries in order and asks for itself again at its next
 * retry. Every minute, and when the process starts listening (at
 * boot, after a lost connection), it asks for every stream and URL with
 * work, since an event told while nobody listened was not heard. Everything
 * is rows (the stream's position, `webhook_delivery`) and jobs in Postgres,
 * so a restart loses nothing; the fan-out moves a stream only from the
 * position it read (exactly once), and a delivery is claimed by an update
 * only one process wins, with a lease (`claimNext`). The retries, the backoff,
 * the dead ones and the signature are `DeliverWebhooksUseCase`'s.
 */
export class WebhookJobs {
  /** Devices whose relay is being asked for, and whether an event came
   *  meanwhile. */
  private readonly asking = new Map<string, boolean>();

  constructor(
    private readonly queue: IWebhookQueue,
    private readonly deliveries: IWebhookDeliveriesRepository,
    private readonly relay: Pick<RelayEventsUseCase, "execute">,
    private readonly deliver: Pick<DeliverWebhooksUseCase, "execute">,
    private readonly logger: Pick<ILoggerProvider, "error">,
  ) {}

  /** A device has new events: its relay is asked for. */
  onEvent(deviceId: string): void {
    if (this.asking.has(deviceId)) {
      this.asking.set(deviceId, true);
      return;
    }
    this.asking.set(deviceId, false);
    void this.queue
      .relay(deviceId)
      .catch((error: unknown) =>
        this.logger.error(
          { job: "webhooks", deviceId, error: errorName(error) },
          "the relay of a device was not asked for",
        ),
      )
      .finally(() => {
        const again = this.asking.get(deviceId);
        this.asking.delete(deviceId);
        if (again) this.onEvent(deviceId);
      });
  }

  /** The `webhook-relay` job. More than a turn's worth goes on in the next.
   *  A relay that fails may have saved deliveries it did not ask for: the
   *  device's URLs with pending ones are asked for, and the relay again. */
  runRelay({ deviceId }: WebhookRelayJob): Promise<void> {
    return runOrAskAgain(
      async () => {
        if (await this.relay.execute(deviceId)) {
          await this.queue.relay(deviceId);
        }
      },
      async (runAt) => {
        await this.askTargets(deviceId);
        await this.queue.relay(deviceId, runAt);
      },
      (error) => this.failed("the relay of a device failed", error, deviceId),
    );
  }

  /** The `webhook-deliver` job: again at the URL's next attempt. */
  runDeliver(target: DeliveryWork): Promise<void> {
    return runOrAskAgain(
      async () => {
        const next = await this.deliver.execute(target);
        if (next) await this.queue.deliver(target, next);
      },
      (runAt) => this.queue.deliver(target, runAt),
      (error) =>
        this.failed("the deliveries of a URL failed", error, target.deviceId),
    );
  }

  /** Asks once for every stream and URL with work. */
  async catchUp(dueOnly = false): Promise<void> {
    const now = new Date();
    await recoverBoth(
      recoverPages<string>(
        CATCH_UP_LIMIT,
        (after) => this.deliveries.pendingStreams(CATCH_UP_LIMIT, after),
        (id) => this.queue.relay(id),
      ),
      this.askTargets(undefined, dueOnly ? now : undefined),
    );
  }

  private askTargets(deviceId?: string, until?: Date) {
    return recoverPages<PendingTarget>(
      CATCH_UP_LIMIT,
      (after) =>
        this.deliveries.pendingTargets(CATCH_UP_LIMIT, deviceId, after, until),
      async ({ target, dueAt }) => {
        if (!until || dueAt <= until) await this.queue.deliver(target, dueAt);
      },
    );
  }

  private failed(message: string, error: unknown, deviceId: string): void {
    this.logger.error(
      { job: "webhooks", deviceId, error: errorName(error) },
      message,
    );
  }
}

/**
 * Runs the webhook jobs in this process, asked for by every new event (from
 * the connector or the API), and returns how to stop listening (the queue
 * waits for the jobs running).
 */
export async function startWebhookJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<() => void> {
  const jobs = new WebhookJobs(
    container.resolve<IWebhookQueue>(DI_TOKENS.WebhookQueue),
    container.resolve<IWebhookDeliveriesRepository>(
      DI_TOKENS.WebhookDeliveriesRepository,
    ),
    container.resolve(RelayEventsUseCase),
    container.resolve(DeliverWebhooksUseCase),
    logger,
  );
  await workers.work<WebhookRelayJob>(
    WEBHOOK_RELAY_QUEUE,
    { concurrency: RELAY_CONCURRENCY },
    (job) => jobs.runRelay(job),
  );
  await workers.work<DeliveryWork>(
    WEBHOOK_DELIVER_QUEUE,
    { concurrency: DELIVERY_CONCURRENCY },
    (job) => jobs.runDeliver(job),
  );
  await workers.work(WEBHOOK_SWEEP_QUEUE, { concurrency: 1 }, () =>
    jobs.catchUp(true),
  );
  await workers.schedule(WEBHOOK_SWEEP_QUEUE, "* * * * *");
  const catchUp = () =>
    void jobs
      .catchUp()
      .catch((error: unknown) =>
        logger.error(
          { job: "webhooks", error: errorName(error) },
          "the webhooks were not caught up",
        ),
      );
  // The listener may already listen (another reader started it): its
  // `listening` then does not come, so the catch-up runs here too.
  const unsubscribe = container
    .resolve<IDeviceEventsListener>(DI_TOKENS.DeviceEventsListener)
    .subscribe((deviceId) => jobs.onEvent(deviceId), catchUp);
  catchUp();
  return unsubscribe;
}
