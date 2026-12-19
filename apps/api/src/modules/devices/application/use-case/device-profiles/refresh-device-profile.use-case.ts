import { randomUUID } from "node:crypto";
import { injectAll, inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IDeviceProfileSource } from "@modules/devices/domain/provider/device-profile-source.interface";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";
import type { IDeviceProfilesRepository } from "@modules/devices/domain/repository/device-profiles-repository.interface";
import {
  deviceAvatarKey,
  type DeviceProfileWork,
  type ProfilePhoto,
} from "@modules/devices/domain/value-object/device-profile";
import type { IStorageProvider } from "@shared/provider/storage-provider.interface";

/** A profile photo is far smaller: the providers shrink it. */
export const MAX_DEVICE_AVATAR_BYTES = 5 * 1024 * 1024;
/** Only what a browser shows as an image without running anything. */
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const photoType = (photo: ProfilePhoto): string | null => {
  const type = photo.mimeType.split(";")[0]!.trim().toLowerCase();
  return PHOTO_TYPES.has(type) &&
    photo.data.length > 0 &&
    photo.data.length <= MAX_DEVICE_AVATAR_BYTES
    ? type
    : null;
};

/**
 * Run by the `device-profile` job, on connection or by request: reads the device's own profile from the
 * provider of its type and saves it. A new photo gets a new key, and the file
 * it took the place of is deleted here. A manual refresh keeps the current
 * photo if the provider returns no usable image.
 */
@injectable()
export class RefreshDeviceProfileUseCase {
  constructor(
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devicesRepository: IDevicesRepository,
    @inject(DI_TOKENS.DeviceProfilesRepository)
    private readonly profiles: IDeviceProfilesRepository,
    @injectAll(DI_TOKENS.DeviceProfileSource)
    private readonly sources: IDeviceProfileSource[],
    @inject(DI_TOKENS.StorageProvider)
    private readonly storage: IStorageProvider,
  ) {}

  async execute({
    deviceId,
    replaceAvatarBefore,
  }: DeviceProfileWork): Promise<void> {
    const device = await this.devicesRepository.findByIdInternal(deviceId);
    if (!device) return;
    const source = this.sources.find(({ type }) => type === device.type);
    const fetched = source ? await source.fetchProfile(device) : null;
    const now = new Date();
    if (!fetched) {
      await this.profiles.saveInternal(deviceId, null, now);
      return;
    }

    let avatarKey: string | null | undefined;
    let localPhoto: ProfilePhoto | undefined;
    const uploadedAt = device.profile.avatarUploadedAt;
    const manual = replaceAvatarBefore !== undefined;
    if (
      uploadedAt &&
      (!manual || uploadedAt.getTime() >= replaceAvatarBefore)
    ) {
      avatarKey = undefined;
    } else {
      const type = fetched.photo && photoType(fetched.photo);
      if (fetched.photo && type) {
        if (this.storage.isConfigured()) {
          avatarKey = deviceAvatarKey(device.accountId, deviceId, randomUUID());
          await this.storage.upload(fetched.photo.data, avatarKey, type);
        } else {
          avatarKey = `db/${randomUUID()}`;
          localPhoto = { data: fetched.photo.data, mimeType: type };
        }
      } else {
        avatarKey = manual ? undefined : null;
      }
    }

    const saved = await this.profiles.saveInternal(
      deviceId,
      {
        name: fetched.name,
        about: fetched.about,
        handle: fetched.handle,
        avatarKey,
        ...(localPhoto && { localPhoto }),
        ...(avatarKey && uploadedAt && { replaceUploadedAt: uploadedAt }),
      },
      now,
    );
    // The device went away, or the user uploaded a photo meanwhile: this one
    // has no row to be found by.
    if (!saved && avatarKey && !localPhoto)
      await this.storage.delete(avatarKey);
    // Saved: nothing names the photo it had before any more. A file that
    // stays is only unreachable, so a failure here is not the job's.
    const replaced = device.profile.avatarKey;
    if (
      saved &&
      avatarKey !== undefined &&
      replaced &&
      !replaced.startsWith("db/") &&
      this.storage.isConfigured()
    ) {
      await this.storage.delete(replaced).catch(() => undefined);
    }
  }
}
