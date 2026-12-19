import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { JobWorkers } from "@core/provider/queue";
import { SendScheduledMessageUseCase } from "@modules/conversations/application/use-case/scheduled-messages";
import type { IScheduledMessageQueue } from "@modules/conversations/domain/provider/scheduled-message-queue.interface";
import type { IScheduledMessagesRepository } from "@modules/conversations/domain/repository/scheduled-messages-repository.interface";
import {
  SCHEDULED_MESSAGE_SEND_QUEUE,
  type ScheduledMessageSendJob,
} from "@modules/conversations/infrastructure/provider/job-scheduled-message-queue.provider";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Messages sent at once in each process. */
const SEND_CONCURRENCY = 4;

/**
 * The job of the scheduled messages: `scheduled-message-send` sends one
 * message at its time, asked for when it is scheduled or moved. The send
 * settles its own failure in the row (FAILED), so the job only fails when the
 * database does, and pg-boss tries it again. A job that finds another one
 * sending its message asks for itself once that lease ends. When the process
 * starts, every message that still waits is asked for once (a job already
 * waiting stays as it is; one whose time passed runs now).
 */
export async function startScheduledMessageJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "error">,
): Promise<void> {
  const queue = container.resolve<IScheduledMessageQueue>(
    DI_TOKENS.ScheduledMessageQueue,
  );
  await workers.work<ScheduledMessageSendJob>(
    SCHEDULED_MESSAGE_SEND_QUEUE,
    { concurrency: SEND_CONCURRENCY },
    async ({ accountId, id, scheduledAt }) => {
      const at = new Date(scheduledAt);
      try {
        const again = await container
          .resolve(SendScheduledMessageUseCase)
          .execute(id, at);
        if (again) await queue.sendAt(accountId, id, at, again);
      } catch (error) {
        logger.error(
          {
            job: SCHEDULED_MESSAGE_SEND_QUEUE,
            scheduledMessageId: id,
            error: error instanceof Error ? error.name : "unknown",
          },
          "a scheduled message could not be settled",
        );
        throw error;
      }
    },
  );
  const repository = container.resolve<IScheduledMessagesRepository>(
    DI_TOKENS.ScheduledMessagesRepository,
  );
  const batchSize = 100;
  let after: { id: string; scheduledAt: Date } | undefined;
  for (;;) {
    const pending = await repository.pendingInternal(batchSize, after);
    for (const { accountId, id, scheduledAt } of pending) {
      await queue.sendAt(accountId, id, scheduledAt);
    }
    if (pending.length < batchSize) break;
    after = pending.at(-1);
  }
}
