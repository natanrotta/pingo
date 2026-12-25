import { mockJobQueue, mockLoggerProvider } from "@test/mocks";
import { ACTION_RUN_QUEUE, ActionRunQueue } from "./action-run-queue";

const action = { accountId: "a", id: "act" };

describe("ActionRunQueue", () => {
  it("asks for one run per action", async () => {
    const queue = mockJobQueue();
    await new ActionRunQueue(queue, mockLoggerProvider()).ask(action);
    expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      ACTION_RUN_QUEUE,
      action,
      { key: "act" },
    );
  });

  it("never fails: the yes is saved, and the sweep asks again", async () => {
    const queue = mockJobQueue();
    const logger = mockLoggerProvider();
    queue.enqueue.mockRejectedValue(new Error("db away"));
    await expect(
      new ActionRunQueue(queue, logger).ask(action),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledOnce();
  });
});
