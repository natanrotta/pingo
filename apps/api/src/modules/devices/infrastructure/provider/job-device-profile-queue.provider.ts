import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IDeviceProfileQueue } from "@modules/devices/domain/provider/device-profile-queue.interface";
import type { IJobQueue } from "@shared/provider";

export const DEVICE_PROFILE_QUEUE = "device-profile";

export interface DeviceProfileJob {
  deviceId: string;
}

@injectable()
export class JobDeviceProfileQueue implements IDeviceProfileQueue {
  constructor(@inject(DI_TOKENS.JobQueue) private readonly queue: IJobQueue) {}

  refresh(deviceId: string): Promise<void> {
    const job: DeviceProfileJob = { deviceId };
    return this.queue.enqueue(DEVICE_PROFILE_QUEUE, job, { key: deviceId });
  }
}
