import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import {
  ACTION_WEBHOOK_QUEUE,
  type ActionWebhookJob,
} from "@modules/ai-actions/application/service/action-decided-notifier";
import { QueueActionWebhookUseCase } from "@modules/ai-actions/application/use-case/actions";
import type { IJobQueue } from "@shared/provider/job-queue.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const ACTION_WEBHOOK_CONCURRENCY = 4;

export interface ActionWebhookJobDeps {
  webhook: Pick<QueueActionWebhookUseCase, "execute">;
  queue: IJobQueue;
  logger: Pick<ILoggerProvider, "error">;
}

/** The `ai-action-webhook` job: saves the `action.decided` owed to the agent.
 *  Its attempts are the ones of every webhook. */
export async function runActionWebhook(
  { accountId, actionId }: ActionWebhookJob,
  { webhook, queue, logger }: ActionWebhookJobDeps,
): Promise<void> {
  await runOrAskAgain(
    () => webhook.execute(accountId, actionId),
    (runAt) =>
      queue.enqueue(
        ACTION_WEBHOOK_QUEUE,
        { accountId, actionId },
        { key: actionId, runAt },
      ),
    (error) =>
      logger.error(
        {
          job: ACTION_WEBHOOK_QUEUE,
          actionId,
          error: error instanceof Error ? error.name : "unknown",
        },
        "action.decided was not queued",
      ),
  );
}

export async function startActionWebhookJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<void> {
  const deps: ActionWebhookJobDeps = {
    webhook: container.resolve(QueueActionWebhookUseCase),
    queue: container.resolve<IJobQueue>(DI_TOKENS.JobQueue),
    logger,
  };
  await workers.work<ActionWebhookJob>(
    ACTION_WEBHOOK_QUEUE,
    { concurrency: ACTION_WEBHOOK_CONCURRENCY },
    (job) => runActionWebhook(job, deps),
  );
}
