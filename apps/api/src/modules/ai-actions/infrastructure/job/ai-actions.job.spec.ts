import type { JobWorkers } from "@core/provider/queue";
import { ACTION_RUN_QUEUE } from "@modules/ai-actions/application/service/action-run-queue";
import {
  RunApprovedActionUseCase,
  SweepAiActionsUseCase,
} from "@modules/ai-actions/application/use-case/actions";
import {
  ACTION_SWEEP_CRON,
  ACTION_SWEEP_QUEUE,
  runApprovedAction,
  startAiActionJobs,
} from "./ai-actions.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

const job = { accountId: "a", id: "act" };

describe("the jobs of the actions", () => {
  it("an error is logged with no content, and never asked for again", async () => {
    const run = { execute: vi.fn().mockRejectedValue(new RangeError("away")) };
    const logger = { error: vi.fn() };
    await expect(
      runApprovedAction(job, { run, logger }),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      { job: ACTION_RUN_QUEUE, actionId: "act", error: "RangeError" },
      expect.any(String),
    );
  });

  it("starts the worker of the runs and the sweep of every minute", async () => {
    const run = { execute: vi.fn(async () => undefined) };
    const sweep = { execute: vi.fn(async () => undefined) };
    registry.set(RunApprovedActionUseCase, run);
    registry.set(SweepAiActionsUseCase, sweep);
    const handlers = new Map<string, (data: unknown) => Promise<unknown>>();
    const workers = {
      work: vi.fn(
        async (
          name: string,
          _options: unknown,
          handler: (data: unknown) => Promise<unknown>,
        ) => void handlers.set(name, handler),
      ),
      schedule: vi.fn(async () => undefined),
    };
    await startAiActionJobs(workers as unknown as JobWorkers, {
      error: vi.fn(),
    });
    await handlers.get(ACTION_RUN_QUEUE)!(job);
    expect(run.execute).toHaveBeenCalledExactlyOnceWith(job);
    await handlers.get(ACTION_SWEEP_QUEUE)!({});
    expect(sweep.execute).toHaveBeenCalledExactlyOnceWith();
    expect(workers.schedule).toHaveBeenCalledExactlyOnceWith(
      ACTION_SWEEP_QUEUE,
      ACTION_SWEEP_CRON,
    );
  });
});
