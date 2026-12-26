import { container } from "tsyringe";
import type { JobWorkers } from "@core/provider/queue";
import {
  ACTION_RUN_QUEUE,
  type ActionRunJob,
} from "@modules/ai-actions/application/service/action-run-queue";
import {
  RunApprovedActionUseCase,
  SweepAiActionsUseCase,
} from "@modules/ai-actions/application/use-case/actions";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const ACTION_SWEEP_QUEUE = "ai-action-sweep";
/** Every minute, once for all the processes. */
export const ACTION_SWEEP_CRON = "* * * * *";
/** Approved actions each process runs at once. */
export const ACTION_RUN_CONCURRENCY = 4;

export interface ActionRunJobDeps {
  run: Pick<RunApprovedActionUseCase, "execute">;
  logger: Pick<ILoggerProvider, "error">;
}

/**
 * The `ai-action-run` job: what was approved, once. An error is not asked for
 * again here: before the action started, the sweep does it; after, nobody
 * knows whether it was done, and the sweep asks a person.
 */
export async function runApprovedAction(
  job: ActionRunJob,
  { run, logger }: ActionRunJobDeps,
): Promise<void> {
  try {
    await run.execute(job);
  } catch (error) {
    logger.error(
      {
        job: ACTION_RUN_QUEUE,
        actionId: job.id,
        error: error instanceof Error ? error.name : "unknown",
      },
      "approved ai action was left midway",
    );
  }
}

export async function startAiActionJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<void> {
  const run = container.resolve(RunApprovedActionUseCase);
  const sweep = container.resolve(SweepAiActionsUseCase);
  await workers.work<ActionRunJob>(
    ACTION_RUN_QUEUE,
    { concurrency: ACTION_RUN_CONCURRENCY },
    (job) => runApprovedAction(job, { run, logger }),
  );
  await workers.work(ACTION_SWEEP_QUEUE, { concurrency: 1 }, () =>
    sweep.execute(),
  );
  await workers.schedule(ACTION_SWEEP_QUEUE, ACTION_SWEEP_CRON);
}
