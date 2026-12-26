import { operationContext } from "../../operation-context";
/** A job that failed is asked for again this much later. */
export const FAILED_JOB_RETRY_MS = 60_000;

/**
 * Runs a job that asks for itself again (a chain: the sends of an account, a
 * URL's deliveries, a device's files). A failure is reported and the job is
 * asked for again later, instead of being raised: pg-boss gives up after a few
 * retries, and the chain would end with them, its work left until a restart.
 * Only when that ask fails too is the error raised, for pg-boss to retry.
 */
export async function runOrAskAgain(
  run: () => Promise<void>,
  askAgain: (runAt: Date) => Promise<void>,
  onFailure: (error: unknown) => void,
): Promise<void> {
  try {
    await run();
  } catch (error) {
    onFailure(error);
    await askAgain(new Date(Date.now() + FAILED_JOB_RETRY_MS));
    const context = operationContext.getStore();
    if (context && "parentJobId" in context) context.rescheduled = true;
  }
}
