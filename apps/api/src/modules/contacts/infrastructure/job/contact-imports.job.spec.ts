import { DI_TOKENS } from "@core/container/tokens";
import {
  FAILED_JOB_RETRY_MS,
  type JobHandler,
  type JobWorkers,
} from "@core/provider/queue";
import { RunContactImportUseCase } from "@modules/contacts/application/use-case/imports";
import { FakeContactImportQueue } from "@modules/contacts/test/fake-contact-import-queue";
import { CONTACT_IMPORT_QUEUE } from "@modules/contacts/infrastructure/provider/job-contact-import-queue.provider";
import {
  IMPORT_CONCURRENCY,
  IMPORT_MAX_FAILURES,
  startContactImportJobs,
} from "./contact-imports.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

const setup = async () => {
  const handlers = new Map<string, JobHandler<object>>();
  const workers: JobWorkers = {
    work: vi.fn(async (name: string, _options, given) => {
      handlers.set(name, given as JobHandler<object>);
    }) as JobWorkers["work"],
    schedule: vi.fn(),
  };
  const queue = new FakeContactImportQueue();
  const runImport = { execute: vi.fn().mockResolvedValue(false) };
  const imports = {
    finish: vi.fn().mockResolvedValue(null),
    processingInternal: vi
      .fn()
      .mockResolvedValue([{ accountId: "a", id: "i1" }]),
  };
  registry.set(DI_TOKENS.ContactImportQueue, queue);
  registry.set(DI_TOKENS.ContactImportsRepository, imports);
  registry.set(RunContactImportUseCase, runImport);
  const logger = { error: vi.fn() };
  await startContactImportJobs(workers, logger);
  const run = (data: object) => handlers.get(CONTACT_IMPORT_QUEUE)!(data);
  return { workers, queue, runImport, run, imports, logger };
};

describe("contact import jobs", () => {
  it("works the queue and asks, at boot, for the imports left running", async () => {
    const { workers, queue } = await setup();
    expect(workers.work).toHaveBeenCalledWith(
      CONTACT_IMPORT_QUEUE,
      { concurrency: IMPORT_CONCURRENCY },
      expect.any(Function),
    );
    expect(queue.runs).toEqual([{ accountId: "a", importId: "i1" }]);
  });

  it("asks for the next turn while lines are left", async () => {
    const { queue, runImport, run } = await setup();
    queue.runs.length = 0;
    runImport.execute.mockResolvedValueOnce(true);
    await run({ accountId: "a", importId: "i1" });
    expect(runImport.execute).toHaveBeenCalledWith({
      accountId: "a",
      id: "i1",
    });
    expect(queue.runs).toEqual([{ accountId: "a", importId: "i1" }]);
  });

  it("asks for none when the import is done", async () => {
    const { queue, run } = await setup();
    queue.runs.length = 0;
    await run({ accountId: "a", importId: "i1" });
    expect(queue.runs).toEqual([]);
  });

  it("a turn that fails is logged and asked for again later, not raised", async () => {
    const { queue, runImport, run, logger } = await setup();
    queue.runs.length = 0;
    runImport.execute.mockRejectedValueOnce(new TypeError("db down"));
    const before = Date.now();
    await expect(
      run({ accountId: "a", importId: "i1" }),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      {
        job: CONTACT_IMPORT_QUEUE,
        importId: "i1",
        failures: 1,
        error: "TypeError",
      },
      expect.any(String),
    );
    const [again] = queue.runs;
    expect(again?.importId).toBe("i1");
    expect(again?.failures).toBe(1);
    expect(again?.runAt?.getTime()).toBeGreaterThanOrEqual(
      before + FAILED_JOB_RETRY_MS,
    );
  });

  it("ends the import FAILED once its turns failed too many times in a row", async () => {
    const { queue, runImport, run, imports } = await setup();
    queue.runs.length = 0;
    runImport.execute.mockRejectedValueOnce(new TypeError("db down"));
    await run({
      accountId: "a",
      importId: "i1",
      failures: IMPORT_MAX_FAILURES - 1,
    });
    expect(imports.finish).toHaveBeenCalledWith("a", "i1", {
      status: "FAILED",
      errorCode: "INTERNAL_ERROR",
    });
    expect(queue.runs).toEqual([]);
  });
});

it("defers a saturated account without consuming the import failure budget", async () => {
  const { TooManyRequestsError } = await import("@shared/error");
  const { queue, runImport, run, imports } = await setup();
  runImport.execute.mockRejectedValueOnce(new TooManyRequestsError());
  await run({ accountId: "a", importId: "i2", failures: 1 });
  expect(imports.finish).not.toHaveBeenCalled();
  expect(queue.runs.at(-1)).toMatchObject({
    accountId: "a",
    importId: "i2",
    failures: 1,
    runAt: expect.any(Date),
  });
});
