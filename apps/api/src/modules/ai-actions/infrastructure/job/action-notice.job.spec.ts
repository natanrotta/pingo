import { ACTION_NOTICE_QUEUE } from "@modules/ai-actions/application/service/action-notice.service";
import {
  ACCOUNT,
  PHONE,
  setupNotices,
} from "@modules/ai-actions/test/notices-harness";
import { mockJobQueue } from "@test/mocks";
import {
  NOTICE_REPLIES_QUEUE,
  NotifierLookup,
  runActionNotice,
  runNoticeReplies,
} from "./action-notice.job";

const world = async () => {
  const base = await setupNotices();
  const queue = mockJobQueue();
  const logger = { error: vi.fn() };
  const action = await base.ask();
  const job = {
    accountId: ACCOUNT,
    actionId: action.id,
    type: "approval" as const,
  };
  const run = () =>
    runActionNotice(job, { send: base.sendNotice, queue, logger });
  return { ...base, queue, logger, action, job, run };
};

describe("the ai-action-notice job", () => {
  it("sent: the message goes out and the history says so", async () => {
    const { run, pairNotifier, verifyPhone, channel, eventsOf, action, queue } =
      await world();
    await pairNotifier();
    verifyPhone();
    await run();
    expect(channel.sent).toHaveLength(1);
    expect(channel.sent[0]?.phone).toBe(PHONE);
    expect(eventsOf(action.id)).toContain("notice_sent");
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("failed: the history says so, and it is not tried again", async () => {
    const { run, pairNotifier, verifyPhone, channel, eventsOf, action, queue } =
      await world();
    await pairNotifier();
    verifyPhone();
    channel.failure = new Error("whatsapp away");
    await run();
    expect(eventsOf(action.id)).toContain("notice_failed");
    expect(eventsOf(action.id)).not.toContain("notice_sent");
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("switch off: nothing is sent and nothing is written", async () => {
    const {
      run,
      pairNotifier,
      verifyPhone,
      settings,
      channel,
      eventsOf,
      action,
    } = await world();
    await pairNotifier();
    verifyPhone();
    settings.seed(ACCOUNT, { approvalsOn: false });
    await run();
    expect(channel.sent).toEqual([]);
    expect(eventsOf(action.id)).not.toContain("notice_sent");
    expect(eventsOf(action.id)).not.toContain("notice_failed");
  });

  it("no notifier: the notice failed, and the request still waits", async () => {
    const { run, verifyPhone, channel, actions, action } = await world();
    verifyPhone();
    await run();
    expect(channel.sent).toEqual([]);
    expect(actions.events.get(action.id)?.at(-1)).toMatchObject({
      type: "notice_failed",
      detail: { reason: "no_notifier" },
    });
    expect((await actions.findById(ACCOUNT, action.id))?.status).toBe(
      "pending",
    );
  });

  it("asks again only when the attempt itself broke", async () => {
    const { job, queue, logger } = await world();
    await runActionNotice(job, {
      send: {
        execute: vi.fn(async () => {
          throw new Error("db away");
        }),
      },
      queue,
      logger,
    });
    expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      ACTION_NOTICE_QUEUE,
      job,
      { key: `${job.actionId}:approval`, runAt: expect.any(Date) },
    );
    expect(logger.error).toHaveBeenCalledOnce();
  });
});

describe("the ai-notice-replies job", () => {
  const setup = (hasMore: boolean | Error, notifierId: string | null) => {
    const queue = mockJobQueue();
    const handle = {
      execute: vi.fn(async () => {
        if (hasMore instanceof Error) throw hasMore;
        return hasMore;
      }),
    };
    const deps = {
      handle,
      devices: {
        findNotifier: vi.fn(async () =>
          notifierId ? ({ id: notifierId } as never) : null,
        ),
      },
      queue,
      logger: { error: vi.fn() },
    };
    return { deps, queue, handle };
  };
  const job = { accountId: ACCOUNT, deviceId: "notifier-1" };

  it("reads a page, and asks for the next when there is more", async () => {
    const done = setup(false, "notifier-1");
    await runNoticeReplies(job, done.deps);
    expect(done.handle.execute).toHaveBeenCalledExactlyOnceWith(job);
    expect(done.queue.enqueue).not.toHaveBeenCalled();

    const more = setup(true, "notifier-1");
    await runNoticeReplies(job, more.deps);
    expect(more.queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      NOTICE_REPLIES_QUEUE,
      job,
      { key: "notifier-1" },
    );
  });

  it("reads nothing of a device that is not the account's notifier", async () => {
    for (const notifierId of [null, "another-notifier"]) {
      const { deps, handle, queue } = setup(false, notifierId);
      await runNoticeReplies(job, deps);
      expect(deps.devices.findNotifier).toHaveBeenCalledWith(ACCOUNT);
      expect(handle.execute).not.toHaveBeenCalled();
      expect(queue.enqueue).not.toHaveBeenCalled();
    }
  });

  it("asks again later when the read broke", async () => {
    const { deps, queue } = setup(new Error("db away"), "notifier-1");
    await runNoticeReplies(job, deps);
    expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      NOTICE_REPLIES_QUEUE,
      job,
      { key: "notifier-1", runAt: expect.any(Date) },
    );
    expect(deps.logger.error).toHaveBeenCalledOnce();
  });
});

describe("NotifierLookup", () => {
  it("asks once per device, notifier or not", async () => {
    const findNotifierAccountInternal = vi.fn(async (deviceId: string) =>
      deviceId === "notifier-1" ? ACCOUNT : null,
    );
    const lookup = new NotifierLookup({ findNotifierAccountInternal });
    expect(await lookup.accountOf("notifier-1")).toBe(ACCOUNT);
    expect(await lookup.accountOf("device-1")).toBeNull();
    expect(await lookup.accountOf("notifier-1")).toBe(ACCOUNT);
    expect(await lookup.accountOf("device-1")).toBeNull();
    expect(findNotifierAccountInternal).toHaveBeenCalledTimes(2);
  });
});
