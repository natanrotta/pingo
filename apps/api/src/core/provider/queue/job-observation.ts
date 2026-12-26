import { operationContext } from "../../operation-context";
import type { ILoggerProvider } from "@shared/provider";
interface Attempt {
  id: string;
  createdOn: Date;
  startAfter: Date;
  retryLimit: number;
  retryCount: number;
}
export async function observeJob(
  queue: string,
  attempt: Attempt,
  logger: ILoggerProvider,
  run: () => Promise<void>,
  pool?: { activeAtStart: number; capacity: number },
) {
  const start = Date.now();
  const metrics = {
    queue,
    ...pool,
    jobId: attempt.id,
    attempt: attempt.retryCount + 1,
    ageMs: Math.max(0, start - attempt.createdOn.getTime()),
    delayMs: Math.max(0, start - attempt.startAfter.getTime()),
  };
  const context: {
    parentJobId: string;
    parentAttempt: number;
    rescheduled?: boolean;
  } = { parentJobId: attempt.id, parentAttempt: metrics.attempt };
  try {
    await operationContext.run(context, run);
    logger.info(
      {
        ...metrics,
        durationMs: Date.now() - start,
        outcome: context.rescheduled ? "rescheduled" : "completed",
      },
      "job finished",
    );
  } catch (error) {
    logger.warn(
      {
        ...metrics,
        durationMs: Date.now() - start,
        outcome: attempt.retryCount >= attempt.retryLimit ? "failed" : "retry",
      },
      "job failed",
    );
    throw error;
  }
}
