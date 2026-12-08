import { ACTION_WEBHOOK_QUEUE } from "@modules/ai-actions/application/service/action-decided-notifier";
import { actionWebhookRetryAt, runActionWebhook } from "./action-webhook.job";

const NOW = new Date("2026-12-08T12:00:00Z");
const job = { accountId: "a", actionId: "action-1" };

const setup = (outcome: "sent" | "retry" | Error) => {
  const enqueue = vi.fn(async () => undefined);
  const deps = {
    deliver: {
      execute: vi.fn(async () => {
        if (outcome instanceof Error) throw outcome;
        return outcome;
      }),
    },
    queue: { enqueue },
    logger: { error: vi.fn() },
  };
  return { deps, enqueue };
};

describe("runActionWebhook", () => {
  it("is done when it was delivered", async () => {
    const { deps, enqueue } = setup("sent");
    await runActionWebhook(job, deps, NOW);
    expect(enqueue).not.toHaveBeenCalled();
  });

  it("asks for the next attempt later each time", async () => {
    const { deps, enqueue } = setup("retry");
    await runActionWebhook({ ...job, failures: 2 }, deps, NOW);
    expect(enqueue).toHaveBeenCalledExactlyOnceWith(
      ACTION_WEBHOOK_QUEUE,
      { ...job, failures: 3 },
      { key: "action-1", runAt: new Date("2026-12-08T12:04:00Z") },
    );
    expect(actionWebhookRetryAt(20, NOW)).toEqual(
      new Date("2026-12-08T13:00:00Z"),
    );
  });

  it("asks again when the attempt itself broke", async () => {
    const { deps, enqueue } = setup(new Error("db away"));
    await runActionWebhook(job, deps, NOW);
    expect(enqueue).toHaveBeenCalledOnce();
    expect(deps.logger.error).toHaveBeenCalledOnce();
  });
});
