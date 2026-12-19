import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IDeviceProfileQueue } from "@modules/devices/domain/provider/device-profile-queue.interface";
import type { IJobQueue } from "@shared/provider";

export const DEVICE_PROFILE_QUEUE = "device-profile";

export type { DeviceProfileWork as DeviceProfileJob } from "@modules/devices/domain/value-object/device-profile";

@injectable()
export class JobDeviceProfileQueue implements IDeviceProfileQueue {
  constructor(@inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue) {}

  refresh(deviceId: string, replaceAvatarBefore?: number): Promise<void> {
    const job = { deviceId, replaceAvatarBefore };
    return this.queue.enqueue(DEVICE_PROFILE_QUEUE, job, { key: deviceId });
  }
}
