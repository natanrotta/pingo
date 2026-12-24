import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { runOrAskAgain, type JobWorkers } from "@core/provider/queue";
import { RunCustomFieldRolloutUseCase } from "@modules/custom-fields/application/use-case/templates";
import type { ICustomFieldRolloutQueue } from "@modules/custom-fields/domain/provider/custom-field-rollout-queue.interface";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import {
  CUSTOM_FIELD_ROLLOUT_QUEUE,
  type CustomFieldRolloutJob,
} from "@modules/custom-fields/infrastructure/provider/job-custom-field-rollout-queue.provider";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Rollouts run at once in each process. */
export const ROLLOUT_CONCURRENCY = 2;

/** Turns of a rollout that may fail in a row before it ends FAILED. */
export const ROLLOUT_MAX_FAILURES = 5;

/** What waits when every record left is held by somebody else's write. */
export const ROLLOUT_HELD_RETRY_MS = 5_000;

/**
 * The changes of a template taken to the records that already have it:
 * `custom-field-rollout` moves a turn of them and asks for the next while some
 * are left. A turn that fails is asked for again a minute later, up to
 * `ROLLOUT_MAX_FAILURES` in a row, then the rollout ends FAILED and waits for
 * somebody to ask for it again. When the process starts, the ones left halfway
 * are asked for once.
 */
export async function startCustomFieldRolloutJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<void> {
  const queue = container.resolve<ICustomFieldRolloutQueue>(
    DI_TOKENS.CustomFieldRolloutQueue,
  );
  const templates = container.resolve<ICustomFieldTemplatesRepository>(
    DI_TOKENS.CustomFieldTemplatesRepository,
  );
  await workers.work<CustomFieldRolloutJob>(
    CUSTOM_FIELD_ROLLOUT_QUEUE,
    { concurrency: ROLLOUT_CONCURRENCY },
    ({ accountId, templateId, failures = 0 }) =>
      runOrAskAgain(
        async () => {
          const { moved, isPending } = await container
            .resolve(RunCustomFieldRolloutUseCase)
            .execute(accountId, templateId);
          if (!isPending) return;
          const runAt =
            moved > 0
              ? undefined
              : new Date(Date.now() + ROLLOUT_HELD_RETRY_MS);
          await queue.run(accountId, templateId, runAt);
        },
        async (runAt) => {
          if (failures + 1 >= ROLLOUT_MAX_FAILURES)
            await templates.failRollout(accountId, templateId);
          else await queue.run(accountId, templateId, runAt, failures + 1);
        },
        (error) =>
          logger.error(
            {
              job: CUSTOM_FIELD_ROLLOUT_QUEUE,
              templateId,
              failures: failures + 1,
              error: error instanceof Error ? error.name : "unknown",
            },
            "a turn of the changes of a template of custom fields failed",
          ),
      ),
  );
  for (const { accountId, id } of await templates.rolloutsInternal())
    await queue.run(accountId, id);
}
