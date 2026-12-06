import { DI_TOKENS } from "@core/container/tokens";
import type { JobHandler, JobWorkers } from "@core/provider/queue";
import { RefreshDeviceProfileUseCase } from "@modules/devices/application/use-case/device-profiles";
import { DEVICE_PROFILE_QUEUE } from "@modules/devices/infrastructure/provider/job-device-profile-queue.provider";
import { mockDeviceProfilesRepository } from "@modules/devices/test/mock-device-profiles.repository";
import { runDeviceProfile, startDeviceProfileJobs } from "./device-profile.job";

const registry = vi.hoisted(() => new Map<unknown, unknown>());
vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: (token: unknown) => registry.get(token) },
}));

describe("the device-profile job", () => {
  const now = new Date("2026-12-04T12:00:00Z");
  const refresh = { execute: vi.fn() };
  const logger = { warn: vi.fn() };
  let profiles: ReturnType<typeof mockDeviceProfilesRepository>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ now, toFake: ["Date"] });
    profiles = mockDeviceProfilesRepository();
    refresh.execute.mockResolvedValue(undefined);
    registry
      .set(DI_TOKENS.DeviceProfilesRepository, profiles)
      .set(RefreshDeviceProfileUseCase, refresh);
  });
  afterEach(() => vi.useRealTimers());

  it("refreshes the device it was asked for", async () => {
    await runDeviceProfile({ deviceId: "d-1" }, logger);
    expect(refresh.execute).toHaveBeenCalledExactlyOnceWith({
      deviceId: "d-1",
    });
    expect(profiles.endInternal).not.toHaveBeenCalled();
  });

  it("a refresh that fails ends with the old profile, and is not raised (no retry)", async () => {
    refresh.execute.mockRejectedValueOnce(new TypeError("offline"));
    await expect(
      runDeviceProfile({ deviceId: "d-1" }, logger),
    ).resolves.toBeUndefined();
    expect(profiles.endInternal).toHaveBeenCalledExactlyOnceWith("d-1", now);
    expect(logger.warn).toHaveBeenCalledWith(
      { deviceId: "d-1", error: "TypeError" },
      expect.any(String),
    );
  });

  it("runs its queue in the process", async () => {
    const handlers = new Map<string, JobHandler<object>>();
    const workers: JobWorkers = {
      work: vi.fn(async (name: string, _options, handler) => {
        handlers.set(name, handler as JobHandler<object>);
      }) as JobWorkers["work"],
      schedule: vi.fn(),
    };
    await startDeviceProfileJobs(workers, logger);
    await handlers.get(DEVICE_PROFILE_QUEUE)!({ deviceId: "d-2" });
    expect(refresh.execute).toHaveBeenCalledWith({ deviceId: "d-2" });
  });
});
