import { DI_TOKENS } from "@core/container/tokens";
import {
  FAILED_JOB_RETRY_MS,
  type JobHandler,
  type JobWorkers,
} from "@core/provider/queue";
import { FakeDeviceEventsListener } from "@modules/events/test/fake-device-events.listener";
import {
  DeliverWebhooksUseCase,
  RelayEventsUseCase,
} from "@modules/webhooks/application/use-case/webhooks";
import type { DeliveryWork } from "@modules/webhooks/domain/value-object/delivery-work";
import {
  WEBHOOK_DELIVER_QUEUE,
  WEBHOOK_RELAY_QUEUE,
} from "@modules/webhooks/infrastructure/provider/job-webhook-queue.provider";
import { mockWebhookDeliveriesRepository } from "@modules/webhooks/test/mock-webhook-deliveries.repository";
import { CATCH_UP_LIMIT, startWebhookJobs, WebhookJobs } from "./webhook.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

const target: DeliveryWork = { deviceId: "a", hook: "onReceive" };
const LATER = new Date("2026-12-04T12:05:00Z");

/** Lets the promises already resolved run their callbacks. */
const settle = () => new Promise((done) => setTimeout(done, 0));

describe("the webhook jobs", () => {
  const relay = { execute: vi.fn<(deviceId: string) => Promise<boolean>>() };
  const deliver = {
    execute: vi.fn<(target: DeliveryWork) => Promise<Date | null>>(),
  };
  const queue = {
    relay: vi.fn<(deviceId: string, runAt?: Date) => Promise<void>>(),
    deliver: vi.fn<(target: DeliveryWork, runAt?: Date) => Promise<void>>(),
  };
  const logger = { error: vi.fn() };
  let deliveries: ReturnType<typeof mockWebhookDeliveriesRepository>;
  let jobs: WebhookJobs;

  beforeEach(() => {
    vi.clearAllMocks();
    queue.relay.mockResolvedValue(undefined);
    queue.deliver.mockResolvedValue(undefined);
    relay.execute.mockResolvedValue(false);
    deliver.execute.mockResolvedValue(null);
    deliveries = mockWebhookDeliveriesRepository();
    jobs = new WebhookJobs(queue, deliveries, relay, deliver, logger);
  });

  it("an event asks for its device's relay", async () => {
    jobs.onEvent("a");
    await settle();
    expect(queue.relay).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("events while one ask is on the way make one more ask, not one each", async () => {
    let answer!: () => void;
    queue.relay.mockReturnValueOnce(new Promise((done) => (answer = done)));
    jobs.onEvent("a");
    jobs.onEvent("a");
    jobs.onEvent("a");
    expect(queue.relay).toHaveBeenCalledTimes(1);
    answer();
    await settle();
    expect(queue.relay).toHaveBeenCalledTimes(2);
  });

  it("an ask that fails is logged, with no content", async () => {
    queue.relay.mockRejectedValueOnce(new RangeError("db down"));
    jobs.onEvent("a");
    await settle();
    expect(logger.error).toHaveBeenCalledWith(
      { job: "webhooks", deviceId: "a", error: "RangeError" },
      expect.any(String),
    );
  });

  it("a relay with more events asks for itself again; one done does not", async () => {
    relay.execute.mockResolvedValueOnce(true);
    await jobs.runRelay({ deviceId: "a" });
    expect(queue.relay).toHaveBeenCalledExactlyOnceWith("a");
    await jobs.runRelay({ deviceId: "a" });
    expect(queue.relay).toHaveBeenCalledOnce();
  });

  it("a URL's job asks for itself at its next attempt, or not at all", async () => {
    deliver.execute.mockResolvedValueOnce(LATER);
    await jobs.runDeliver(target);
    expect(queue.deliver).toHaveBeenCalledExactlyOnceWith(target, LATER);
    await jobs.runDeliver(target);
    expect(queue.deliver).toHaveBeenCalledOnce();
  });

  it("a relay that fails asks for the device's pending URLs and itself a minute later, not raised", async () => {
    const before = Date.now();
    relay.execute.mockRejectedValueOnce(new TypeError("x"));
    deliveries.pendingTargets.mockResolvedValueOnce([{ target, dueAt: LATER }]);
    await expect(jobs.runRelay({ deviceId: "a" })).resolves.toBeUndefined();
    expect(deliveries.pendingTargets).toHaveBeenCalledWith(
      CATCH_UP_LIMIT,
      "a",
      undefined,
      undefined,
    );
    expect(queue.deliver).toHaveBeenCalledExactlyOnceWith(target, LATER);
    const [deviceId, runAt] = queue.relay.mock.calls[0]!;
    expect(deviceId).toBe("a");
    expect(runAt!.getTime()).toBeGreaterThanOrEqual(
      before + FAILED_JOB_RETRY_MS,
    );
    expect(logger.error).toHaveBeenCalledWith(
      { job: "webhooks", deviceId: "a", error: "TypeError" },
      expect.any(String),
    );
  });

  it("a URL's job that fails asks for itself a minute later, not raised", async () => {
    const before = Date.now();
    deliver.execute.mockRejectedValueOnce(new TypeError("y"));
    await expect(jobs.runDeliver(target)).resolves.toBeUndefined();
    const [asked, runAt] = queue.deliver.mock.calls[0]!;
    expect(asked).toEqual(target);
    expect(runAt!.getTime()).toBeGreaterThanOrEqual(
      before + FAILED_JOB_RETRY_MS,
    );
  });

  it("a failure the queue cannot take either is raised: pg-boss retries the job", async () => {
    relay.execute.mockRejectedValueOnce(new TypeError("x"));
    queue.relay.mockRejectedValueOnce(new Error("queue down"));
    await expect(jobs.runRelay({ deviceId: "a" })).rejects.toThrow(
      "queue down",
    );
  });

  it("the catch-up asks for every stream and URL with work, each at its time", async () => {
    deliveries.pendingStreams.mockResolvedValueOnce(["a", "b"]);
    deliveries.pendingTargets.mockResolvedValueOnce([{ target, dueAt: LATER }]);
    await jobs.catchUp();
    expect(deliveries.pendingStreams).toHaveBeenCalledWith(
      CATCH_UP_LIMIT,
      undefined,
    );
    expect(deliveries.pendingTargets).toHaveBeenCalledWith(
      CATCH_UP_LIMIT,
      undefined,
      undefined,
      undefined,
    );
    expect(queue.relay.mock.calls).toEqual([["a"], ["b"]]);
    expect(queue.deliver).toHaveBeenCalledExactlyOnceWith(target, LATER);
  });

  describe("started in a process", () => {
    let listener: FakeDeviceEventsListener;
    let handlers: Map<string, JobHandler<object>>;
    let workers: JobWorkers;

    beforeEach(() => {
      listener = new FakeDeviceEventsListener();
      handlers = new Map();
      workers = {
        work: vi.fn(async (name: string, _options, handler) => {
          handlers.set(name, handler as JobHandler<object>);
        }) as JobWorkers["work"],
        schedule: vi.fn(),
      };
      registry
        .set(DI_TOKENS.WebhookQueue, queue)
        .set(DI_TOKENS.WebhookDeliveriesRepository, deliveries)
        .set(DI_TOKENS.DeviceEventsListener, listener)
        .set(RelayEventsUseCase, relay)
        .set(DeliverWebhooksUseCase, deliver);
    });

    it("runs both queues, and a new event asks for the relay", async () => {
      const unsubscribe = await startWebhookJobs(workers, logger);
      expect([...handlers.keys()]).toEqual([
        WEBHOOK_RELAY_QUEUE,
        WEBHOOK_DELIVER_QUEUE,
        "webhook-sweep",
      ]);
      listener.emit("a");
      await settle();
      expect(queue.relay).toHaveBeenCalledWith("a");
      await handlers.get(WEBHOOK_RELAY_QUEUE)!({ deviceId: "a" });
      expect(relay.execute).toHaveBeenCalledWith("a");
      unsubscribe();
      expect(listener.size).toBe(0);
    });

    it("recovers missed notifications without restarting, even if another enqueue fails", async () => {
      await startWebhookJobs(workers, logger);
      await settle();
      expect(workers.schedule).toHaveBeenCalledWith(
        "webhook-sweep",
        "* * * * *",
      );
      deliveries.pendingStreams.mockResolvedValueOnce(["a", "b"]);
      deliveries.pendingTargets.mockResolvedValueOnce([
        { target, dueAt: new Date(0) },
        { target, dueAt: new Date(Date.now() + 60000) },
      ]);
      queue.relay.mockRejectedValueOnce(new Error("offline"));
      await expect(handlers.get("webhook-sweep")!({})).rejects.toThrow(
        "offline",
      );
      expect(queue.relay).toHaveBeenCalledWith("b");
      expect(queue.deliver).toHaveBeenCalledTimes(1);
    });

    it("catches up at start and each time the listener listens again", async () => {
      await startWebhookJobs(workers, logger);
      await settle();
      expect(deliveries.pendingStreams).toHaveBeenCalledTimes(1);
      listener.listen();
      await settle();
      expect(deliveries.pendingStreams).toHaveBeenCalledTimes(2);
    });

    it("a catch-up that fails is logged and does not stop the start", async () => {
      deliveries.pendingStreams.mockRejectedValueOnce(new RangeError("down"));
      await expect(startWebhookJobs(workers, logger)).resolves.toBeTypeOf(
        "function",
      );
      await settle();
      expect(logger.error).toHaveBeenCalledWith(
        { job: "webhooks", error: "RangeError" },
        expect.any(String),
      );
    });
  });
});
