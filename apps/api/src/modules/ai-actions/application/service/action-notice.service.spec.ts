import { mockJobQueue, mockLoggerProvider } from "@test/mocks";
import {
  ACTION_NOTICE_QUEUE,
  ActionNoticeService,
} from "./action-notice.service";

describe("ActionNoticeService", () => {
  it("queues one notice per action and kind", async () => {
    const queue = mockJobQueue();
    await new ActionNoticeService(queue, mockLoggerProvider()).notify(
      "account-1",
      "action-1",
      "approval",
    );
    expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      ACTION_NOTICE_QUEUE,
      { accountId: "account-1", actionId: "action-1", type: "approval" },
      { key: "action-1:approval" },
    );
  });

  it("never fails what asked for it", async () => {
    const queue = mockJobQueue();
    queue.enqueue.mockRejectedValue(new Error("queue away"));
    const logger = mockLoggerProvider();
    await expect(
      new ActionNoticeService(queue, logger).notify("a", "action-1", "handoff"),
    ).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledOnce();
  });
});
