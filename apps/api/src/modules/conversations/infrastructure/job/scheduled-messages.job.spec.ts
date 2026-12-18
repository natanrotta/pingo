import { DI_TOKENS } from "@core/container/tokens";
import type { JobHandler, JobWorkers } from "@core/provider/queue";
import { SendScheduledMessageUseCase } from "@modules/conversations/application/use-case/scheduled-messages";
import { SCHEDULED_MESSAGE_SEND_QUEUE } from "@modules/conversations/infrastructure/provider/job-scheduled-message-queue.provider";
import { FakeScheduledMessageQueue } from "@modules/conversations/test/fake-scheduled-message-queue";
import { startScheduledMessageJobs } from "./scheduled-messages.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

const AT = new Date("2026-12-12T12:00:00.000Z");
const LATER = new Date("2026-12-12T12:02:00.000Z");
const JOB = { accountId: "a", id: "s1", scheduledAt: AT.toISOString() };

const setup = async (
  rows = [{ accountId: "a", id: "waiting", scheduledAt: LATER }],
) => {
  let handler: JobHandler<object> | undefined;
  const workers: JobWorkers = {
    work: vi.fn(async (_queue: string, _options, run) => {
      handler = run as JobHandler<object>;
    }) as JobWorkers["work"],
    schedule: vi.fn(),
  };
  const queue = new FakeScheduledMessageQueue();
  const send = { execute: vi.fn().mockResolvedValue(null) };
  registry.set(DI_TOKENS.ScheduledMessageQueue, queue);
  const pendingInternal = vi.fn(
    async (limit: number, after?: { id: string }) => {
      const start = after
        ? rows.findIndex((row) => row.id === after.id) + 1
        : 0;
      return rows.slice(start, start + limit);
    },
  );
  registry.set(DI_TOKENS.ScheduledMessagesRepository, { pendingInternal });
  registry.set(SendScheduledMessageUseCase, send);
  const logger = { error: vi.fn() };
  await startScheduledMessageJobs(workers, logger);
  return {
    workers,
    pendingInternal,
    queue,
    send,
    logger,
    run: (data: object) => handler!(data),
  };
};

describe("scheduled message jobs", () => {
  it("resumes all pages of tied schedules with their original account", async () => {
    const rows = Array.from({ length: 201 }, (_, i) => ({
      id: String(i).padStart(3, "0"),
      accountId: i % 2 ? "a" : "b",
      scheduledAt: AT,
    }));
    const { pendingInternal, queue } = await setup(rows);
    expect(pendingInternal.mock.calls).toEqual([
      [100, undefined],
      [100, rows[99]],
      [100, rows[199]],
    ]);
    expect(queue.sendAt.mock.calls).toEqual(
      rows.map((row) => [row.accountId, row.id, AT]),
    );
  });

  it("works the queue of the sends", async () => {
    const { workers } = await setup();
    expect(workers.work).toHaveBeenCalledExactlyOnceWith(
      SCHEDULED_MESSAGE_SEND_QUEUE,
      { concurrency: 4 },
      expect.any(Function),
    );
  });

  it("asks once, at boot, for every message that still waits", async () => {
    const { queue } = await setup();
    expect(queue.sendAt).toHaveBeenCalledWith("a", "waiting", LATER);
    expect(queue.asked).toEqual([{ id: "waiting", scheduledAt: LATER }]);
  });

  it("sends the message of the job, for the time the job is for", async () => {
    const { run, send, queue } = await setup();
    await run(JOB);
    expect(send.execute).toHaveBeenCalledExactlyOnceWith("s1", AT);
    expect(queue.asked).toHaveLength(1);
  });

  it("asks for itself again when another job is sending the message", async () => {
    const { run, send, queue } = await setup();
    send.execute.mockResolvedValue(LATER);
    await run(JOB);
    expect(queue.sendAt).toHaveBeenCalledWith("a", "s1", AT, LATER);
    expect(queue.asked.at(-1)).toEqual({
      id: "s1",
      scheduledAt: AT,
      runAt: LATER,
    });
  });

  it("raises what it could not settle, for the queue to try again, logging only its kind", async () => {
    const { run, send, logger } = await setup();
    send.execute.mockRejectedValue(new RangeError("Bom dia! broke the pool"));
    await expect(run(JOB)).rejects.toThrow(RangeError);
    expect(logger.error).toHaveBeenCalledExactlyOnceWith(
      {
        job: SCHEDULED_MESSAGE_SEND_QUEUE,
        scheduledMessageId: "s1",
        error: "RangeError",
      },
      expect.any(String),
    );
  });
});
