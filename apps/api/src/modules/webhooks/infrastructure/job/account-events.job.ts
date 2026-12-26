import { recoverBoth, recoverPages } from "@shared/util/recovery";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import type { IAccountEventsListener } from "@modules/events/domain/provider/account-events-listener.interface";
import {
  DeliverAccountWebhooksUseCase,
  RelayAccountEventsUseCase,
} from "@modules/webhooks/application/use-case/account-webhooks";
import { DeliverAgentWebhooksUseCase } from "@modules/webhooks/application/use-case/agent-webhooks";
import type { IEventDeliveryQueue } from "@modules/webhooks/domain/provider/event-delivery-queue.interface";
import type { IAccountEventRelayRepository } from "@modules/webhooks/domain/repository/account-event-relay-repository.interface";
import type {
  PendingTarget,
  IWebhookDeliveriesRepository,
} from "@modules/webhooks/domain/repository/webhook-deliveries-repository.interface";
import type { EventWork } from "@modules/webhooks/domain/value-object/delivery-work";
import {
  EVENT_DELIVER_QUEUE,
  EVENT_RELAY_QUEUE,
  type EventRelayJob,
} from "@modules/webhooks/infrastructure/provider/job-event-delivery-queue.provider";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const EVENT_SWEEP_QUEUE = "event-sweep";
/** Every minute, once for all the processes. */
export const EVENT_SWEEP_CRON = "* * * * *";
/** Lines delivered at once by each process, and accounts relayed. */
export const EVENT_DELIVERY_CONCURRENCY = 32;
export const EVENT_RELAY_CONCURRENCY = 4;
/** Lines per recovery page. */
export const SWEEP_LIMIT = 10_000;

export interface AccountEventJobsDeps {
  queue: IEventDeliveryQueue;
  relays: Pick<IAccountEventRelayRepository, "pending">;
  deliveries: Pick<IWebhookDeliveriesRepository, "pendingLines">;
  relay: Pick<RelayAccountEventsUseCase, "execute">;
  toWebhook: Pick<DeliverAccountWebhooksUseCase, "execute">;
  toAgent: Pick<DeliverAgentWebhooksUseCase, "execute">;
  logger: Pick<ILoggerProvider, "error">;
}

/**
 * What happens in the accounts, on its way out. A new event (Postgres tells,
 * whoever wrote it) asks for its account's relay; the relay numbers the events,
 * saves the deliveries and asks for each line's; a line's job sends its due
 * deliveries in order and asks for itself again at its next retry. As with the
 * devices' webhooks, everything is rows and jobs in Postgres. An event told
 * while nobody listened, a module turned on again and an ask that failed after
 * its rows were saved are found by the sweep, every minute.
 */
export class AccountEventJobs {
  /** Accounts whose relay is being asked for, and whether an event came
   *  meanwhile. */
  private readonly asking = new Map<string, boolean>();

  constructor(private readonly deps: AccountEventJobsDeps) {}

  /** An account has new events: its relay is asked for. */
  onEvent(accountId: string): void {
    if (this.asking.has(accountId)) {
      this.asking.set(accountId, true);
      return;
    }
    this.asking.set(accountId, false);
    void this.deps.queue
      .relay(accountId)
      .catch((error: unknown) =>
        this.failed("the relay was not asked for", error, { accountId }),
      )
      .finally(() => {
        const again = this.asking.get(accountId);
        this.asking.delete(accountId);
        if (again) this.onEvent(accountId);
      });
  }

  /** The `event-relay` job: again when a mass operation may be over. */
  runRelay({ accountId }: EventRelayJob): Promise<void> {
    const { queue, relay } = this.deps;
    return runOrAskAgain(
      async () => {
        const next = await relay.execute(accountId);
        if (next) await queue.relay(accountId, next);
      },
      (runAt) => queue.relay(accountId, runAt),
      (error) => this.failed("the relay failed", error, { accountId }),
    );
  }

  /** The `event-deliver` job: again at the line's next attempt. */
  runDeliver(work: EventWork): Promise<void> {
    const { queue, toWebhook, toAgent } = this.deps;
    return runOrAskAgain(
      async () => {
        const next =
          "webhookId" in work
            ? await toWebhook.execute(work)
            : await toAgent.execute(work);
        if (next) await queue.deliver(work, next);
      },
      (runAt) => queue.deliver(work, runAt),
      (error) => this.failed("the deliveries failed", error, { ...work }),
    );
  }

  /** Asks for every account with events left behind and every line due. One
   *  that waits for a retry has its own job. */
  async sweep(): Promise<void> {
    const { queue, relays, deliveries } = this.deps;
    const now = new Date();
    await recoverBoth(
      recoverPages<string>(
        SWEEP_LIMIT,
        (after) => relays.pending(SWEEP_LIMIT, after),
        (id) => queue.relay(id),
      ),
      recoverPages<PendingTarget<EventWork>>(
        SWEEP_LIMIT,
        (after) => deliveries.pendingLines(SWEEP_LIMIT, undefined, after, now),
        async ({ target, dueAt }) => {
          if (dueAt <= now) await queue.deliver(target);
        },
      ),
    );
  }

  private failed(
    message: string,
    error: unknown,
    about: Record<string, string>,
  ): void {
    this.deps.logger.error(
      {
        job: "account-events",
        ...about,
        error: error instanceof Error ? error.name : "unknown",
      },
      message,
    );
  }
}

/** Runs the jobs of the accounts' events in this process, and returns how to
 *  stop listening. */
export async function startAccountEventJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<() => void> {
  const jobs = new AccountEventJobs({
    queue: container.resolve(DI_TOKENS.EventDeliveryQueue),
    relays: container.resolve(DI_TOKENS.AccountEventRelayRepository),
    deliveries: container.resolve(DI_TOKENS.WebhookDeliveriesRepository),
    relay: container.resolve(RelayAccountEventsUseCase),
    toWebhook: container.resolve(DeliverAccountWebhooksUseCase),
    toAgent: container.resolve(DeliverAgentWebhooksUseCase),
    logger,
  });
  await workers.work<EventRelayJob>(
    EVENT_RELAY_QUEUE,
    { concurrency: EVENT_RELAY_CONCURRENCY },
    (job) => jobs.runRelay(job),
  );
  await workers.work<EventWork>(
    EVENT_DELIVER_QUEUE,
    { concurrency: EVENT_DELIVERY_CONCURRENCY },
    (job) => jobs.runDeliver(job),
  );
  await workers.work(EVENT_SWEEP_QUEUE, { concurrency: 1 }, () => jobs.sweep());
  await workers.schedule(EVENT_SWEEP_QUEUE, EVENT_SWEEP_CRON);
  return container
    .resolve<IAccountEventsListener>(DI_TOKENS.AccountEventsListener)
    .subscribe((accountId) => jobs.onEvent(accountId));
}
