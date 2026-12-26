import type { JobHandler, JobWorkers } from "@core/provider/queue";
import { AnnounceStalledDealsUseCase } from "@modules/pipeline/application/use-case/deals";
import {
  STALLED_DEALS_CRON,
  STALLED_DEALS_QUEUE,
  startStalledDealJobs,
} from "./stalled-deals.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

describe("the stalled deals job", () => {
  it("looks at them every hour, once for all the processes", async () => {
    const announce = { execute: vi.fn().mockResolvedValue({ told: 0 }) };
    registry.set(AnnounceStalledDealsUseCase, announce);
    let handler: JobHandler<object> | undefined;
    const workers: JobWorkers = {
      work: vi.fn(async (_name: string, _options, run) => {
        handler = run as JobHandler<object>;
      }) as JobWorkers["work"],
      schedule: vi.fn(async () => undefined),
    };
    await startStalledDealJobs(workers);
    expect(workers.work).toHaveBeenCalledWith(
      STALLED_DEALS_QUEUE,
      { concurrency: 1 },
      expect.any(Function),
    );
    expect(workers.schedule).toHaveBeenCalledWith(
      STALLED_DEALS_QUEUE,
      STALLED_DEALS_CRON,
    );
    await handler!({});
    expect(announce.execute).toHaveBeenCalledOnce();
  });
});
