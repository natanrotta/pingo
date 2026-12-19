import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { JobWorkers } from "@core/provider/queue";
import { RefreshDeviceProfileUseCase } from "@modules/devices/application/use-case/device-profiles";
import type { IDeviceProfilesRepository } from "@modules/devices/domain/repository/device-profiles-repository.interface";
import {
  DEVICE_PROFILE_QUEUE,
  type DeviceProfileJob,
} from "@modules/devices/infrastructure/provider/job-device-profile-queue.provider";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Refreshes at once in each process. */
export const DEVICE_PROFILE_CONCURRENCY = 2;

/** The `device-profile` job: the refresh a person asked for. One that fails
 *  ends with the old profile in place, and is not tried again by itself. */
export async function runDeviceProfile(
  job: DeviceProfileJob,
  logger: Pick<ILoggerProvider, "warn">,
): Promise<void> {
  const { deviceId } = job;
  try {
    await container.resolve(RefreshDeviceProfileUseCase).execute(job);
  } catch (error) {
    await container
      .resolve<IDeviceProfilesRepository>(DI_TOKENS.DeviceProfilesRepository)
      .endInternal(deviceId, new Date());
    logger.warn(
      { deviceId, error: error instanceof Error ? error.name : "unknown" },
      "the profile of a device was not refreshed",
    );
  }
}

export async function startDeviceProfileJobs(
  workers: JobWorkers,
  logger: Pick<ILoggerProvider, "warn">,
): Promise<void> {
  await workers.work<DeviceProfileJob>(
    DEVICE_PROFILE_QUEUE,
    { concurrency: DEVICE_PROFILE_CONCURRENCY },
    (job) => runDeviceProfile(job, logger),
  );
}
