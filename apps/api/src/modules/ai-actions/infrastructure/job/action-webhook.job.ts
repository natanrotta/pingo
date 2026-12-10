import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import {
  ACTION_WEBHOOK_QUEUE,
  type ActionWebhookJob,
} from "@modules/ai-actions/application/service/action-decided-notifier";
import { DeliverActionWebhookUseCase } from "@modules/ai-actions/application/use-case/actions";
import type { IJobQueue } from "@shared/provider/job-queue.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const ACTION_WEBHOOK_CONCURRENCY = 4;

/** The wait before attempt n + 1: 1, 2, 4… minutes, up to an hour. */
export const actionWebhookRetryAt = (failures: number, now: Date): Date =>
  new Date(now.getTime() + Math.min(2 ** failures, 60) * 60_000);

export interface ActionWebhookJobDeps {
  deliver: Pick<DeliverActionWebhookUseCase, "execute">;
  queue: IJobQueue;
  logger: Pick<ILoggerProvider, "error">;
}

/**
 * The `ai-action-webhook` job: one attempt to deliver `action.decided`. An
 * attempt the receiver may still take is asked for again, later each time; the
 * use case gives up and writes it in the action's history.
 */
export async function runActionWebhook(
  job: ActionWebhookJob,
  { deliver, queue, logger }: ActionWebhookJobDeps,
  now = new Date(),
): Promise<void> {
  const failures = job.failures ?? 0;
  const again = (runAt: Date) =>
    queue.enqueue(
      ACTION_WEBHOOK_QUEUE,
      { ...job, failures: failures + 1 },
      { key: job.actionId, runAt },
    );
  await runOrAskAgain(
    async () => {
      const outcome = await deliver.execute({ ...job, failures });
      if (outcome === "retry") await again(actionWebhookRetryAt(failures, now));
    },
    again,
    (error) =>
      logger.error(
        {
          job: ACTION_WEBHOOK_QUEUE,
          actionId: job.actionId,
          error: error instanceof Error ? error.name : "unknown",
        },
        "action.decided was not delivered",
      ),
  );
}

export async function startActionWebhookJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<void> {
  const deps: ActionWebhookJobDeps = {
    deliver: container.resolve(DeliverActionWebhookUseCase),
    queue: container.resolve<IJobQueue>(DI_TOKENS.JobQueue),
    logger,
  };
  await workers.work<ActionWebhookJob>(
    ACTION_WEBHOOK_QUEUE,
    { concurrency: ACTION_WEBHOOK_CONCURRENCY },
    (job) => runActionWebhook(job, deps),
  );
}
