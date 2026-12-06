import { container } from "tsyringe";
import type { JobWorkers } from "@core/provider/queue";
import { AnnounceWaitingChatsUseCase } from "@modules/replies/application/use-case/replies";

export const REPLIES_QUEUE = "replies";
/** Every minute, once for all the processes. */
export const REPLIES_CRON = "* * * * *";

/** Calls the agents that have enough chats to answer. */
export async function runReplies(): Promise<void> {
  await container.resolve(AnnounceWaitingChatsUseCase).execute();
}

/** The one routine on a clock: the waiting chats are looked at every minute
 *  (the wait itself is what calls an agent, so no event can). */
export async function startReplyJobs(workers: JobWorkers): Promise<void> {
  await workers.work(REPLIES_QUEUE, { concurrency: 1 }, runReplies);
  await workers.schedule(REPLIES_QUEUE, REPLIES_CRON);
}
