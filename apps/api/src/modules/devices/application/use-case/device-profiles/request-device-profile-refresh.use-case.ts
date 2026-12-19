import { inject, injectable } from "tsyringe";
import type { DeviceResponseDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IDeviceProfileQueue } from "@modules/devices/domain/provider/device-profile-queue.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import type { IDeviceProfilesRepository } from "@modules/devices/domain/repository/device-profiles-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/**
 * "Refresh device data", on any type of device: its own name, number or
 * username, about and photo are read again from the provider, by the
 * device-profile job, within seconds. The device answers at
 * once with `profile.refreshing`; the result comes live.
 */
@injectable()
export class RequestDeviceProfileRefreshUseCase {
  constructor(
    @inject(DI_TOKENS.DeviceProfilesRepository)
    private readonly profiles: IDeviceProfilesRepository,
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devicesRepository: IDevicesRepository,
    @inject(DI_TOKENS.DeviceProfileQueue)
    private readonly queue: IDeviceProfileQueue,
  ) {}

  async execute(
    accountId: string,
    deviceId: string,
    replaceAvatar = false,
  ): Promise<DeviceResponseDTO> {
    const requestedAt = new Date();
    if (!(await this.profiles.request(accountId, deviceId, requestedAt))) {
      throw notFound();
    }
    try {
      await this.queue.refresh(
        deviceId,
        replaceAvatar ? requestedAt.getTime() : undefined,
      );
    } catch (error) {
      // Nobody will refresh it: it must not show as refreshing forever.
      await this.profiles.endInternal(deviceId, new Date());
      throw error;
    }
    const device = await this.devicesRepository.findAny(accountId, deviceId);
    if (!device) throw notFound(); // deleted just now
    return device.toJSON();
  }
}

const notFound = (): NotFoundError =>
  new NotFoundError("Device not found", undefined, ErrorCodes.DEVICE_NOT_FOUND);
