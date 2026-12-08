import { inject, injectable } from "tsyringe";
import type { AiNoticeType } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IJobQueue } from "@shared/provider/job-queue.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const ACTION_NOTICE_QUEUE = "ai-action-notice";

/** An `ai-action-notice` job: which action to tell the user about, and how. */
export interface ActionNoticeJob {
  accountId: string;
  actionId: string;
  type: AiNoticeType;
}

/**
 * Asks for the WhatsApp notice of an action (D32): an approval that was
 * created, a handoff that was opened, an action that failed. Never fails: the
 * action is in the dashboard, which is the source, whatever becomes of the
 * notice.
 */
@injectable()
export class ActionNoticeService {
  constructor(
    @inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue,
    @inject(DI_TOKENS.LoggerProvider) private readonly logger: ILoggerProvider,
  ) {}

  async notify(
    accountId: string,
    actionId: string,
    type: AiNoticeType,
  ): Promise<void> {
    try {
      const job: ActionNoticeJob = { accountId, actionId, type };
      await this.queue.enqueue(ACTION_NOTICE_QUEUE, job, {
        key: `${actionId}:${type}`,
      });
    } catch (error) {
      this.logger.error(
        { err: error, accountId, actionId, type },
        "ai action notice was not queued",
      );
    }
  }
}
