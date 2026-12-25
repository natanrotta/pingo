import { DI_TOKENS } from "@core/container/tokens";
import {
  FAILED_JOB_RETRY_MS,
  type JobHandler,
  type JobWorkers,
} from "@core/provider/queue";
import { RunCustomFieldErasureUseCase } from "@modules/custom-fields/application/use-case/templates";
import { CUSTOM_FIELD_ERASURE_QUEUE } from "@modules/custom-fields/infrastructure/provider/job-custom-field-erasure-queue.provider";
import { FakeCustomFieldErasureQueue } from "@modules/custom-fields/test/fake-custom-field-erasure-queue";
import {
  ERASURE_CONCURRENCY,
  ERASURE_HELD_RETRY_MS,
  startCustomFieldErasureJobs,
} from "./custom-field-erasure.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

const NOW = new Date("2026-12-25T12:00:00.000Z");
const job = { accountId: "a", templateId: "t1" };

const setup = async () => {
  let handler: JobHandler<object> = async () => undefined;
  const workers: JobWorkers = {
    work: vi.fn(async (_name: string, _options, given) => {
      handler = given as JobHandler<object>;
    }) as JobWorkers["work"],
    schedule: vi.fn(),
  };
  const queue = new FakeCustomFieldErasureQueue();
  const turn = {
    execute: vi.fn().mockResolvedValue({ erased: 2, isPending: false }),
  };
  registry.set(DI_TOKENS.CustomFieldErasureQueue, queue);
  registry.set(DI_TOKENS.CustomFieldTemplatesRepository, {
    erasuresInternal: vi.fn().mockResolvedValue([{ accountId: "a", id: "t1" }]),
  });
  registry.set(RunCustomFieldErasureUseCase, turn);
  const logger = { error: vi.fn() };
  await startCustomFieldErasureJobs(workers, logger);
  const atBoot = queue.runs.splice(0);
  return { workers, queue, turn, logger, atBoot, run: () => handler(job) };
};

describe("custom field erasure job", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("works the queue and asks, at boot, for the ones left halfway", async () => {
    const { workers, atBoot } = await setup();
    expect(workers.work).toHaveBeenCalledWith(
      CUSTOM_FIELD_ERASURE_QUEUE,
      { concurrency: ERASURE_CONCURRENCY },
      expect.any(Function),
    );
    expect(atBoot).toEqual([job]);
  });

  it("asks for the next turn only while something is left", async () => {
    const { queue, turn, run } = await setup();
    turn.execute.mockResolvedValueOnce({ erased: 9, isPending: true });
    await run();
    expect(turn.execute).toHaveBeenCalledWith("a", "t1");
    expect(queue.runs.splice(0)).toEqual([job]);
    await run();
    expect(queue.runs).toEqual([]);
  });

  it("waits a little when somebody else holds all that is left", async () => {
    const { queue, turn, run } = await setup();
    turn.execute.mockResolvedValueOnce({ erased: 0, isPending: true });
    await run();
    expect(queue.runs).toEqual([
      { ...job, runAt: new Date(NOW.getTime() + ERASURE_HELD_RETRY_MS) },
    ]);
  });

  it("asks again for a turn that fails", async () => {
    const { queue, turn, logger, run } = await setup();
    turn.execute.mockRejectedValue(new TypeError("db down"));
    await run();
    expect(logger.error).toHaveBeenCalledOnce();
    expect(queue.runs).toEqual([
      { ...job, runAt: new Date(NOW.getTime() + FAILED_JOB_RETRY_MS) },
    ]);
  });
});
