import type { DeviceType } from "@pingo/shared-types";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

export interface ReportDevice {
  deviceId: string;
  name: string;
  type: DeviceType;
}

/** The devices a report is about: the one asked, which must be the account's,
 *  or all of them. */
export async function reportDevices(
  devices: IDevicesRepository,
  accountId: string,
  deviceId: string | undefined,
): Promise<ReportDevice[]> {
  const found = (await devices.list(accountId))
    .filter((device) => !deviceId || device.id === deviceId)
    .map((device): ReportDevice => ({
      deviceId: device.id,
      name: device.name,
      type: device.type,
    }));
  if (deviceId && found.length === 0) {
    throw new NotFoundError(
      "Device not found",
      undefined,
      ErrorCodes.DEVICE_NOT_FOUND,
    );
  }
  return found;
}
