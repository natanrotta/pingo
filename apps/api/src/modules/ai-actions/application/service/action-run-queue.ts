import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { AiActionRef } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";
import type { IJobQueue } from "@shared/provider/job-queue.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const ACTION_RUN_QUEUE = "ai-action-run";

/** An `ai-action-run` job: which approved action to run. */
export type ActionRunJob = AiActionRef;

/**
 * Asks for the run of what was approved. Never fails: the yes is saved, and
 * the sweep asks again for what was not run (`SweepAiActionsUseCase`).
 */
@injectable()
export class ActionRunQueue {
  constructor(
    @inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue,
    @inject(DI_TOKENS.LoggerProvider) private readonly logger: ILoggerProvider,
  ) {}

  async ask({ accountId, id }: AiActionRef): Promise<void> {
    try {
      const job: ActionRunJob = { accountId, id };
      await this.queue.enqueue(ACTION_RUN_QUEUE, job, { key: id });
    } catch (error) {
      this.logger.error(
        { err: error, accountId, actionId: id },
        "approved ai action was not queued",
      );
    }
  }
}
