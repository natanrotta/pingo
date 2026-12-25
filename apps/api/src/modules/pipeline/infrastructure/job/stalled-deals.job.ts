import { container } from "tsyringe";
import type { JobWorkers } from "@core/provider/queue";
import { AnnounceStalledDealsUseCase } from "@modules/pipeline/application/use-case/deals";

export const STALLED_DEALS_QUEUE = "stalled-deals";
/** Every hour, once for all the processes: only time makes a deal stalled. */
export const STALLED_DEALS_CRON = "17 * * * *";

export async function startStalledDealJobs(workers: JobWorkers): Promise<void> {
  const announce = container.resolve(AnnounceStalledDealsUseCase);
  await workers.work(STALLED_DEALS_QUEUE, { concurrency: 1 }, async () => {
    await announce.execute();
  });
  await workers.schedule(STALLED_DEALS_QUEUE, STALLED_DEALS_CRON);
}
