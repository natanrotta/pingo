import { DI_TOKENS } from "@core/container/tokens";
import {
  FAILED_JOB_RETRY_MS,
  type JobHandler,
  type JobWorkers,
} from "@core/provider/queue";
import {
  SendAccountEmailsUseCase,
  StartScheduledEmailCampaignUseCase,
} from "@modules/email-marketing/application/use-case/sends";
import { InMemoryEmailWebhookEventsRepository } from "@modules/email-marketing/test/in-memory-email-webhook-events.repository";
import { FakeEmailSendQueue } from "@modules/email-marketing/test/fake-email-send-queue";
import {
  EMAIL_CAMPAIGN_START_QUEUE,
  EMAIL_CLICK_QUEUE,
  EMAIL_SEND_QUEUE,
} from "@modules/email-marketing/infrastructure/provider/job-email-send-queue.provider";
import { startEmailSendJobs } from "./email-sends.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

const LATER = new Date("2026-03-10T12:00:00Z");

const setup = async () => {
  const handlers = new Map<string, JobHandler<never>>();
  const workers: JobWorkers = {
    work: vi.fn(async (queue: string, _options, handler) => {
      handlers.set(queue, handler as JobHandler<never>);
    }) as JobWorkers["work"],
    schedule: vi.fn(),
  };
  const queue = new FakeEmailSendQueue();
  const send = { execute: vi.fn().mockResolvedValue(null) };
  const start = { execute: vi.fn().mockResolvedValue(true) };
  const sends = {
    pendingInternal: vi.fn().mockResolvedValue({
      accountIds: ["a", "b"],
      scheduled: [{ campaignId: "c", scheduledAt: LATER }],
    }),
  };
  registry.set(DI_TOKENS.EmailSendQueue, queue);
  registry.set(DI_TOKENS.EmailSendsRepository, sends);
  const events = new InMemoryEmailWebhookEventsRepository();
  registry.set(DI_TOKENS.EmailWebhookEventsRepository, events);
  registry.set(SendAccountEmailsUseCase, send);
  registry.set(StartScheduledEmailCampaignUseCase, start);
  const logger = { error: vi.fn() };
  await startEmailSendJobs(workers, logger);
  const run = (name: string, data: object) =>
    (handlers.get(name) as JobHandler<object>)(data);
  return { queue, send, start, run, logger, events };
};

describe("e-mail jobs", () => {
  it("asks once, at boot, for what was left sending or scheduled", async () => {
    const { queue } = await setup();
    expect(queue.sends).toEqual([{ accountId: "a" }, { accountId: "b" }]);
    expect(queue.starts).toEqual([{ campaignId: "c", scheduledAt: LATER }]);
  });

  it("tells of a click at its time", async () => {
    const { events, run } = await setup();
    await run(EMAIL_CLICK_QUEUE, {
      accountId: "a",
      emailId: "em_1",
      at: LATER.toISOString(),
    });
    expect(events.told).toEqual([
      { accountId: "a", emailId: "em_1", at: LATER },
    ]);
  });

  it("a click it could not tell of is asked for again, not lost", async () => {
    const { events, queue, run, logger } = await setup();
    vi.spyOn(events, "tellClickInternal").mockRejectedValueOnce(
      new TypeError("db down"),
    );
    const before = Date.now();
    await run(EMAIL_CLICK_QUEUE, {
      accountId: "a",
      emailId: "em_1",
      at: LATER.toISOString(),
    });
    expect(logger.error).toHaveBeenCalledWith(
      { job: EMAIL_CLICK_QUEUE, accountId: "a", error: "TypeError" },
      expect.any(String),
    );
    const [asked] = queue.clicks;
    expect(asked?.click).toEqual({
      accountId: "a",
      emailId: "em_1",
      at: LATER,
    });
    expect(asked?.runAt.getTime()).toBeGreaterThanOrEqual(
      before + FAILED_JOB_RETRY_MS,
    );
  });

  it("sends a turn of the account and asks for the next one at its time", async () => {
    const { queue, send, run } = await setup();
    queue.sends.length = 0;
    send.execute.mockResolvedValueOnce(LATER);
    await run(EMAIL_SEND_QUEUE, { accountId: "a" });
    expect(send.execute).toHaveBeenCalledWith("a");
    expect(queue.sendFor).toHaveBeenLastCalledWith("a", LATER);
  });

  it("asks for no next turn when the account is done", async () => {
    const { queue, run } = await setup();
    queue.sendFor.mockClear();
    await run(EMAIL_SEND_QUEUE, { accountId: "a" });
    expect(queue.sendFor).not.toHaveBeenCalled();
  });

  it("a turn that fails is logged and the account asked for again later, not raised", async () => {
    const { queue, send, run, logger } = await setup();
    queue.sendFor.mockClear();
    send.execute.mockRejectedValueOnce(new TypeError("db down"));
    const before = Date.now();
    await expect(
      run(EMAIL_SEND_QUEUE, { accountId: "a" }),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(
      { job: EMAIL_SEND_QUEUE, accountId: "a", error: "TypeError" },
      expect.any(String),
    );
    const [accountId, runAt] = queue.sendFor.mock.calls[0]!;
    expect(accountId).toBe("a");
    expect(runAt!.getTime()).toBeGreaterThanOrEqual(
      before + FAILED_JOB_RETRY_MS,
    );
  });

  it("starts a scheduled campaign at its job", async () => {
    const { start, run } = await setup();
    await run(EMAIL_CAMPAIGN_START_QUEUE, { campaignId: "c" });
    expect(start.execute).toHaveBeenCalledWith("c");
  });
});
