import type { JobHandler, JobWorkers } from "@core/provider/queue";
import { AnnounceWaitingChatsUseCase } from "@modules/replies/application/use-case/replies";
import { REPLIES_CRON, REPLIES_QUEUE, startReplyJobs } from "./replies.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

describe("the replies job", () => {
  it("looks at the waiting chats every minute, once for all the processes", async () => {
    const announce = { execute: vi.fn().mockResolvedValue(undefined) };
    registry.set(AnnounceWaitingChatsUseCase, announce);
    let handler: JobHandler<object> | undefined;
    const workers: JobWorkers = {
      work: vi.fn(async (_name: string, _options, run) => {
        handler = run as JobHandler<object>;
      }) as JobWorkers["work"],
      schedule: vi.fn(async () => undefined),
    };
    await startReplyJobs(workers);
    expect(workers.work).toHaveBeenCalledWith(
      REPLIES_QUEUE,
      { concurrency: 1 },
      expect.any(Function),
    );
    expect(workers.schedule).toHaveBeenCalledWith(REPLIES_QUEUE, "* * * * *");
    expect(REPLIES_CRON).toBe("* * * * *");
    await handler!({});
    expect(announce.execute).toHaveBeenCalledOnce();
  });
});
