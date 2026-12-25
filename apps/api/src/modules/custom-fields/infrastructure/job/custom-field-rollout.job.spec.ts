import { DI_TOKENS } from "@core/container/tokens";
import {
  FAILED_JOB_RETRY_MS,
  type JobHandler,
  type JobWorkers,
} from "@core/provider/queue";
import { RunCustomFieldRolloutUseCase } from "@modules/custom-fields/application/use-case/templates";
import { CUSTOM_FIELD_ROLLOUT_QUEUE } from "@modules/custom-fields/infrastructure/provider/job-custom-field-rollout-queue.provider";
import { FakeCustomFieldRolloutQueue } from "@modules/custom-fields/test/fake-custom-field-rollout-queue";
import {
  ROLLOUT_CONCURRENCY,
  ROLLOUT_HELD_RETRY_MS,
  ROLLOUT_MAX_FAILURES,
  startCustomFieldRolloutJobs,
} from "./custom-field-rollout.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

const NOW = new Date("2026-12-24T12:00:00.000Z");
const job = { accountId: "a", templateId: "t1" };

const setup = async () => {
  let handler: JobHandler<object> = async () => undefined;
  const workers: JobWorkers = {
    work: vi.fn(async (_name: string, _options, given) => {
      handler = given as JobHandler<object>;
    }) as JobWorkers["work"],
    schedule: vi.fn(),
  };
  const queue = new FakeCustomFieldRolloutQueue();
  const turn = {
    execute: vi.fn().mockResolvedValue({ moved: 2, isPending: false }),
  };
  const templates = {
    failRollout: vi.fn().mockResolvedValue(undefined),
    rolloutsInternal: vi.fn().mockResolvedValue([{ accountId: "a", id: "t1" }]),
  };
  registry.set(DI_TOKENS.CustomFieldRolloutQueue, queue);
  registry.set(DI_TOKENS.CustomFieldTemplatesRepository, templates);
  registry.set(RunCustomFieldRolloutUseCase, turn);
  const logger = { error: vi.fn() };
  await startCustomFieldRolloutJobs(workers, logger);
  const atBoot = queue.runs.splice(0);
  return {
    workers,
    queue,
    turn,
    templates,
    logger,
    atBoot,
    run: (data: object) => handler(data),
  };
};

describe("custom field rollout job", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("works the queue and asks, at boot, for the ones left halfway", async () => {
    const { workers, atBoot } = await setup();
    expect(workers.work).toHaveBeenCalledWith(
      CUSTOM_FIELD_ROLLOUT_QUEUE,
      { concurrency: ROLLOUT_CONCURRENCY },
      expect.any(Function),
    );
    expect(atBoot).toEqual([job]);
  });

  it("asks for the next turn only while records are left", async () => {
    const { queue, turn, run } = await setup();
    turn.execute.mockResolvedValueOnce({ moved: 500, isPending: true });
    await run(job);
    expect(turn.execute).toHaveBeenCalledWith("a", "t1");
    expect(queue.runs.splice(0)).toEqual([job]);
    await run(job);
    expect(queue.runs).toEqual([]);
  });

  it("waits a little when somebody else holds every record left", async () => {
    const { queue, turn, run } = await setup();
    turn.execute.mockResolvedValueOnce({ moved: 0, isPending: true });
    await run(job);
    expect(queue.runs).toEqual([
      { ...job, runAt: new Date(NOW.getTime() + ROLLOUT_HELD_RETRY_MS) },
    ]);
  });

  it("asks again for a turn that fails, and gives up after the last one", async () => {
    const { queue, turn, templates, logger, run } = await setup();
    turn.execute.mockRejectedValue(new TypeError("db down"));
    await run(job);
    expect(logger.error).toHaveBeenCalledOnce();
    expect(queue.runs.splice(0)).toEqual([
      {
        ...job,
        runAt: new Date(NOW.getTime() + FAILED_JOB_RETRY_MS),
        failures: 1,
      },
    ]);
    await run({ ...job, failures: ROLLOUT_MAX_FAILURES - 1 });
    expect(templates.failRollout).toHaveBeenCalledExactlyOnceWith("a", "t1");
    expect(queue.runs).toEqual([]);
  });
});
