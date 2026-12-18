import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IScheduledMessageQueue } from "@modules/conversations/domain/provider/scheduled-message-queue.interface";
import type { IJobQueue } from "@shared/provider";

export const SCHEDULED_MESSAGE_SEND_QUEUE = "scheduled-message-send";

export interface ScheduledMessageSendJob {
  accountId: string;
  id: string;
  /** ISO instant: the time this job is for. */
  scheduledAt: string;
}

@injectable()
export class JobScheduledMessageQueue implements IScheduledMessageQueue {
  constructor(@inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue) {}

  sendAt(
    accountId: string,
    id: string,
    scheduledAt: Date,
    runAt?: Date,
  ): Promise<void> {
    const at = scheduledAt.toISOString();
    const job: ScheduledMessageSendJob = { accountId, id, scheduledAt: at };
    // One job per time: a new time is another job, the old one finds the
    // message moved.
    return this.queue.enqueue(SCHEDULED_MESSAGE_SEND_QUEUE, job, {
      key: `${id}@${at}`,
      runAt: runAt ?? scheduledAt,
    });
  }
}
