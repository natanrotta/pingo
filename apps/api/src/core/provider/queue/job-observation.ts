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
  try {
    await operationContext.run(
      { parentJobId: attempt.id, parentAttempt: metrics.attempt },
      run,
    );
    logger.info(
      { ...metrics, durationMs: Date.now() - start, outcome: "completed" },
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
