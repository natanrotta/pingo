import { FAILED_JOB_RETRY_MS } from "@core/provider/queue";
import { ACTION_WEBHOOK_QUEUE } from "@modules/ai-actions/application/service/action-decided-notifier";
import { runActionWebhook } from "./action-webhook.job";

const job = { accountId: "a", actionId: "action-1" };

const setup = (execute: () => Promise<void>) => ({
  webhook: { execute: vi.fn(execute) },
  queue: { enqueue: vi.fn(async () => undefined) },
  logger: { error: vi.fn() },
});

describe("runActionWebhook", () => {
  it("saves what the agent is owed, once", async () => {
    const deps = setup(async () => undefined);
    // A job of the version that counted its own attempts.
    await runActionWebhook({ ...job, failures: 2 }, deps);
    expect(deps.webhook.execute).toHaveBeenCalledExactlyOnceWith(
      "a",
      "action-1",
    );
    expect(deps.queue.enqueue).not.toHaveBeenCalled();
  });

  it("asks again when it broke", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-08T12:00:00Z") });
    const deps = setup(() => Promise.reject(new Error("db away")));
    await runActionWebhook(job, deps);
    expect(deps.queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      ACTION_WEBHOOK_QUEUE,
      job,
      {
        key: "action-1",
        runAt: new Date(Date.now() + FAILED_JOB_RETRY_MS),
      },
    );
    expect(deps.logger.error).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});
