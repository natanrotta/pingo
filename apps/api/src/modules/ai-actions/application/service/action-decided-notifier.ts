import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IJobQueue } from "@shared/provider/job-queue.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export const ACTION_WEBHOOK_QUEUE = "ai-action-webhook";

/** An `ai-action-webhook` job: which decision to tell the agent about. */
export interface ActionWebhookJob {
  accountId: string;
  actionId: string;
  /** Of a job queued by the version that made the attempts here; ignored. */
  failures?: number;
}

/**
 * Asks for the `action.decided` webhook of a decision (D37), after the action
 * ran, so it carries the result. Never fails: the decision stands, and the
 * agent can still read it (`actions_get`).
 */
@injectable()
export class ActionDecidedNotifier {
  constructor(
    @inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue,
    @inject(DI_TOKENS.LoggerProvider) private readonly logger: ILoggerProvider,
  ) {}

  async notify(accountId: string, actionId: string): Promise<void> {
    try {
      const job: ActionWebhookJob = { accountId, actionId };
      await this.queue.enqueue(ACTION_WEBHOOK_QUEUE, job, { key: actionId });
    } catch (error) {
      this.logger.error(
        { err: error, accountId, actionId },
        "action.decided was not queued",
      );
    }
  }
}
