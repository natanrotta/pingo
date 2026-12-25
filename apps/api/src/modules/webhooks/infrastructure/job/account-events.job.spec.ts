import { DI_TOKENS } from "@core/container/tokens";
import { FAILED_JOB_RETRY_MS, type JobWorkers } from "@core/provider/queue";
import { FakeDeviceEventsListener } from "@modules/events/test/fake-device-events.listener";
import {
  DeliverAccountWebhooksUseCase,
  RelayAccountEventsUseCase,
} from "@modules/webhooks/application/use-case/account-webhooks";
import { DeliverAgentWebhooksUseCase } from "@modules/webhooks/application/use-case/agent-webhooks";
import type {
  AccountWebhookWork,
  AgentWork,
} from "@modules/webhooks/domain/value-object/delivery-work";
import {
  EVENT_DELIVER_QUEUE,
  EVENT_RELAY_QUEUE,
  JobEventDeliveryQueue,
} from "@modules/webhooks/infrastructure/provider/job-event-delivery-queue.provider";
import { mockEventDeliveryQueue } from "@modules/webhooks/test/mock-account-webhooks.repository";
import { mockWebhookDeliveriesRepository } from "@modules/webhooks/test/mock-webhook-deliveries.repository";
import {
  AccountEventJobs,
  EVENT_SWEEP_CRON,
  EVENT_SWEEP_QUEUE,
  startAccountEventJobs,
} from "./account-events.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

const NOW = new Date("2026-12-25T12:00:00Z");
const LATER = new Date("2026-12-25T12:05:00Z");
const RETRY = new Date(NOW.getTime() + FAILED_JOB_RETRY_MS);
const toWebhookLine: AccountWebhookWork = { accountId: "a", webhookId: "w" };
const toAgentLine: AgentWork = {
  accountId: "a",
  agentId: "g",
  subject: "action:1",
};
const settle = () => new Promise((done) => setImmediate(done));

describe("the jobs of the accounts' events", () => {
  const setup = () => {
    const deps = {
      queue: mockEventDeliveryQueue(),
      relays: { pending: vi.fn(async () => [] as string[]) },
      deliveries: mockWebhookDeliveriesRepository(),
      relay: { execute: vi.fn(async (): Promise<Date | null> => null) },
      toWebhook: { execute: vi.fn(async (): Promise<Date | null> => null) },
      toAgent: { execute: vi.fn(async (): Promise<Date | null> => null) },
      logger: { error: vi.fn() },
    };
    return { ...deps, deps, jobs: new AccountEventJobs(deps) };
  };

  beforeEach(() => void vi.useFakeTimers({ now: NOW, toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("events while one ask is on the way make one more ask, not one each", async () => {
    const { jobs, queue } = setup();
    jobs.onEvent("a");
    jobs.onEvent("a");
    jobs.onEvent("a");
    expect(queue.relay).toHaveBeenCalledTimes(1);
    await settle();
    expect(queue.relay).toHaveBeenCalledTimes(2);
  });

  it("an ask that fails is logged, with no content", async () => {
    const { jobs, queue, logger } = setup();
    queue.relay.mockRejectedValueOnce(new RangeError("db down"));
    jobs.onEvent("a");
    await settle();
    expect(logger.error).toHaveBeenCalledWith(
      { job: "account-events", accountId: "a", error: "RangeError" },
      expect.any(String),
    );
  });

  it("a relay comes back when it says, or not at all", async () => {
    const { jobs, relay, queue } = setup();
    await jobs.runRelay({ accountId: "a" });
    expect(queue.relay).not.toHaveBeenCalled();
    relay.execute.mockResolvedValueOnce(LATER);
    await jobs.runRelay({ accountId: "a" });
    expect(queue.relay).toHaveBeenCalledExactlyOnceWith("a", LATER);
  });

  it("each line goes to its kind of destination, and comes back at its next attempt", async () => {
    const { jobs, toWebhook, toAgent, queue } = setup();
    toWebhook.execute.mockResolvedValueOnce(LATER);
    await jobs.runDeliver(toWebhookLine);
    await jobs.runDeliver(toAgentLine);
    expect(toWebhook.execute).toHaveBeenCalledExactlyOnceWith(toWebhookLine);
    expect(toAgent.execute).toHaveBeenCalledExactlyOnceWith(toAgentLine);
    expect(queue.deliver).toHaveBeenCalledExactlyOnceWith(toWebhookLine, LATER);
  });

  it("a job that fails is asked for a minute later, not raised", async () => {
    const { jobs, relay, toAgent, queue, logger } = setup();
    relay.execute.mockRejectedValueOnce(new TypeError("x"));
    toAgent.execute.mockRejectedValueOnce(new TypeError("y"));
    await jobs.runRelay({ accountId: "a" });
    await jobs.runDeliver(toAgentLine);
    expect(queue.relay).toHaveBeenCalledExactlyOnceWith("a", RETRY);
    expect(queue.deliver).toHaveBeenCalledExactlyOnceWith(toAgentLine, RETRY);
    expect(logger.error).toHaveBeenCalledTimes(2);
  });

  it("the sweep asks for what was left behind, and not for what waits its time", async () => {
    const { jobs, relays, deliveries, queue } = setup();
    relays.pending.mockResolvedValueOnce(["a", "b"]);
    deliveries.pendingLines.mockResolvedValueOnce([
      { target: toWebhookLine, dueAt: NOW },
      { target: toAgentLine, dueAt: LATER },
    ]);
    await jobs.sweep();
    expect(queue.relay.mock.calls).toEqual([["a"], ["b"]]);
    expect(queue.deliver).toHaveBeenCalledExactlyOnceWith(toWebhookLine);
  });

  it("runs the three queues in a process, and stops listening", async () => {
    const { deps, queue, relay } = setup();
    const listener = new FakeDeviceEventsListener();
    registry
      .set(DI_TOKENS.EventDeliveryQueue, deps.queue)
      .set(DI_TOKENS.AccountEventRelayRepository, deps.relays)
      .set(DI_TOKENS.WebhookDeliveriesRepository, deps.deliveries)
      .set(DI_TOKENS.AccountEventsListener, listener)
      .set(RelayAccountEventsUseCase, deps.relay)
      .set(DeliverAccountWebhooksUseCase, deps.toWebhook)
      .set(DeliverAgentWebhooksUseCase, deps.toAgent);
    const handlers = new Map<string, (job: object) => Promise<void>>();
    const workers = {
      work: vi.fn(async (name: string, _options: object, handler) => {
        handlers.set(name, handler);
      }),
      schedule: vi.fn(),
    } as unknown as JobWorkers;

    const stop = await startAccountEventJobs(workers, deps.logger);
    expect([...handlers.keys()]).toEqual([
      EVENT_RELAY_QUEUE,
      EVENT_DELIVER_QUEUE,
      EVENT_SWEEP_QUEUE,
    ]);
    expect(workers.schedule).toHaveBeenCalledWith(
      EVENT_SWEEP_QUEUE,
      EVENT_SWEEP_CRON,
    );
    listener.emit("a");
    expect(queue.relay).toHaveBeenCalledWith("a");
    await handlers.get(EVENT_RELAY_QUEUE)!({ accountId: "a" });
    expect(relay.execute).toHaveBeenCalledWith("a");
    stop();
    expect(listener.size).toBe(0);
  });
});

describe("JobEventDeliveryQueue", () => {
  beforeEach(() => void vi.useFakeTimers({ now: NOW, toFake: ["Date"] }));
  afterEach(() => vi.useRealTimers());

  it("keeps one job per account and per line, for now with no time given", async () => {
    const enqueue = vi.fn(async () => undefined);
    const sut = new JobEventDeliveryQueue({ enqueue });
    await sut.relay("a", LATER);
    await sut.deliver(toWebhookLine);
    await sut.deliver(toAgentLine, LATER);
    expect(enqueue.mock.calls).toEqual([
      [EVENT_RELAY_QUEUE, { accountId: "a" }, { key: "a", runAt: LATER }],
      [EVENT_DELIVER_QUEUE, toWebhookLine, { key: "w", runAt: NOW }],
      [EVENT_DELIVER_QUEUE, toAgentLine, { key: "g/action:1", runAt: LATER }],
    ]);
  });
});
