import { DI_TOKENS } from "@core/container/tokens";
import {
  FAILED_JOB_RETRY_MS,
  type JobHandler,
  type JobWorkers,
} from "@core/provider/queue";
import { ChannelRegistry } from "@modules/conversations/application/service/channel-registry.service";
import {
  FetchAvatarUseCase,
  StoreMessageMediaUseCase,
} from "@modules/conversations/application/use-case/media";
import { mockMessageMediaRepository } from "@modules/conversations/test/mock-message-media.repository";
import { FakeDeviceEventsListener } from "@modules/events/test/fake-device-events.listener";
import { mockJobQueue, mockStorageProvider } from "@test/mocks";
import {
  AVATAR_BATCH,
  AVATAR_PAUSE_MS,
  MEDIA_BATCH,
  MEDIA_LEASE_MS,
  MEDIA_QUEUE,
  MediaJobs,
  startMediaJobs,
} from "./media.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

const settle = () => new Promise((done) => setTimeout(done, 0));

describe("the media jobs", () => {
  const now = new Date("2026-12-03T12:00:00Z");
  const store = { execute: vi.fn() };
  const avatar = { execute: vi.fn() };
  const logger = { warn: vi.fn(), error: vi.fn() };
  let queue: ReturnType<typeof mockJobQueue>;
  let media: ReturnType<typeof mockMessageMediaRepository>;
  let storage: ReturnType<typeof mockStorageProvider>;
  let jobs: MediaJobs;

  const claimed = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ messageId: `m-${i + 1}` }));

  beforeEach(() => {
    vi.clearAllMocks();
    queue = mockJobQueue();
    media = mockMessageMediaRepository();
    storage = mockStorageProvider();
    store.execute.mockResolvedValue(undefined);
    avatar.execute.mockResolvedValue(undefined);
    jobs = new MediaJobs(
      queue,
      media,
      storage,
      store,
      avatar,
      () => ["INSTAGRAM"],
      logger,
    );
  });

  it("an event asks for its device's job", async () => {
    jobs.onEvent("d");
    await settle();
    expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      MEDIA_QUEUE,
      { deviceId: "d" },
      { key: "d", runAt: undefined },
    );
  });

  it("without a storage, nothing is asked for or copied", async () => {
    storage.isConfigured.mockReturnValue(false);
    jobs.onEvent("d");
    await jobs.run({ deviceId: "d" }, now);
    await jobs.catchUp();
    expect(queue.enqueue).not.toHaveBeenCalled();
    expect(media.claimPendingInternal).not.toHaveBeenCalled();
  });

  it("copies the device's pending files, hidden for the lease", async () => {
    media.claimPendingInternal.mockResolvedValue(claimed(2));
    await jobs.run({ deviceId: "d" }, now);
    expect(media.claimPendingInternal).toHaveBeenCalledExactlyOnceWith(
      "d",
      now,
      MEDIA_BATCH,
      new Date(now.getTime() + MEDIA_LEASE_MS),
    );
    expect(store.execute.mock.calls).toEqual([["m-1"], ["m-2"]]);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it("a copy that fails is FAILED, never tried again, and the others go on", async () => {
    media.claimPendingInternal.mockResolvedValue(claimed(2));
    store.execute.mockRejectedValueOnce(new RangeError("gone"));
    await jobs.run({ deviceId: "d" }, now);
    expect(media.settleInternal).toHaveBeenCalledExactlyOnceWith(
      "m-1",
      "FAILED",
    );
    expect(store.execute).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledWith(
      { messageId: "m-1", error: "RangeError" },
      expect.any(String),
    );
  });

  it("a job that fails (not a file) asks for the device a minute later, not raised", async () => {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    media.claimPendingInternal.mockRejectedValueOnce(new TypeError("db down"));
    await expect(jobs.run({ deviceId: "d" }, now)).resolves.toBeUndefined();
    expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      MEDIA_QUEUE,
      { deviceId: "d" },
      { key: "d", runAt: new Date(now.getTime() + FAILED_JOB_RETRY_MS) },
    );
    expect(logger.error).toHaveBeenCalledWith(
      { job: MEDIA_QUEUE, deviceId: "d", error: "TypeError" },
      expect.any(String),
    );
    vi.useRealTimers();
  });

  it("a full batch asks for the device's next job at once", async () => {
    media.claimPendingInternal.mockResolvedValue(claimed(MEDIA_BATCH));
    await jobs.run({ deviceId: "d" }, now);
    expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      MEDIA_QUEUE,
      { deviceId: "d" },
      { key: "d", runAt: undefined },
    );
  });

  it("fetches the device's due photos; a full batch comes back after a pause", async () => {
    vi.useFakeTimers({ now, toFake: ["Date"] });
    const chats = Array.from({ length: AVATAR_BATCH }, (_, i) => `c-${i}`);
    media.claimAvatarChecksInternal.mockResolvedValue(chats);
    avatar.execute.mockRejectedValueOnce(new TypeError("x"));
    await jobs.run({ deviceId: "d" }, now);
    vi.useRealTimers();
    expect(media.claimAvatarChecksInternal).toHaveBeenCalledWith(
      "d",
      ["INSTAGRAM"],
      expect.any(Date),
      now,
      AVATAR_BATCH,
    );
    expect(avatar.execute).toHaveBeenCalledTimes(AVATAR_BATCH);
    expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      MEDIA_QUEUE,
      { deviceId: "d" },
      { key: "d", runAt: new Date(now.getTime() + AVATAR_PAUSE_MS) },
    );
  });

  it("the catch-up asks for every device with pending files, at its time", async () => {
    media.pendingDevicesInternal.mockResolvedValue([
      { deviceId: "d", dueAt: now },
    ]);
    await jobs.catchUp();
    expect(queue.enqueue).toHaveBeenCalledExactlyOnceWith(
      MEDIA_QUEUE,
      { deviceId: "d" },
      { key: "d", runAt: now },
    );
  });

  it("started in a process, it runs the queue, listens and catches up", async () => {
    const listener = new FakeDeviceEventsListener();
    const handlers = new Map<string, JobHandler<object>>();
    const workers: JobWorkers = {
      work: vi.fn(async (name: string, _options, handler) => {
        handlers.set(name, handler as JobHandler<object>);
      }) as JobWorkers["work"],
      schedule: vi.fn(),
    };
    registry
      .set(DI_TOKENS.JobQueue, queue)
      .set(DI_TOKENS.MessageMediaRepository, media)
      .set(DI_TOKENS.StorageProvider, storage)
      .set(DI_TOKENS.DeviceEventsListener, listener)
      .set(ChannelRegistry, { withAvatars: () => ["INSTAGRAM"] })
      .set(StoreMessageMediaUseCase, store)
      .set(FetchAvatarUseCase, avatar);
    const unsubscribe = await startMediaJobs(workers, logger);
    await settle();
    expect(handlers.has(MEDIA_QUEUE)).toBe(true);
    expect(media.pendingDevicesInternal).toHaveBeenCalledOnce();
    listener.emit("d");
    await settle();
    expect(queue.enqueue).toHaveBeenCalledWith(
      MEDIA_QUEUE,
      { deviceId: "d" },
      { key: "d", runAt: undefined },
    );
    unsubscribe();
    expect(listener.size).toBe(0);
  });
});
