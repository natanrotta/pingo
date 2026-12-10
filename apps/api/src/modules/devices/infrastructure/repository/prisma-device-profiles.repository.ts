import { injectable } from "tsyringe";
import { prisma } from "@core/database/prisma/prisma-client";
import { mapPrismaError } from "@core/database/prisma/prisma-error-mapper";
import type { IDeviceProfilesRepository } from "@modules/devices/domain/repository/device-profiles-repository.interface";
import type { SavedDeviceProfile } from "@modules/devices/domain/value-object/device-profile";

const run = async <T>(work: () => Promise<T>): Promise<T> => {
  try {
    return await work();
  } catch (error) {
    throw mapPrismaError(error);
  }
};

@injectable()
export class PrismaDeviceProfilesRepository implements IDeviceProfilesRepository {
  request(accountId: string, deviceId: string, now: Date): Promise<boolean> {
    return run(async () => {
      // Not taken: the caller asks for the device's `device-profile` job.
      const { count } = await prisma.device.updateMany({
        where: { id: deviceId, account_id: accountId, is_notifier: false },
        data: { profile_requested_at: now },
      });
      return count > 0;
    });
  }

  findAvatarKey(accountId: string, deviceId: string): Promise<string | null> {
    return run(async () => {
      const row = await prisma.device.findFirst({
        where: { id: deviceId, account_id: accountId, is_notifier: false },
        select: { avatar_key: true },
      });
      return row?.avatar_key ?? null;
    });
  }

  saveUploadedAvatar(
    accountId: string,
    deviceId: string,
    avatarKey: string,
    now: Date,
  ): Promise<boolean> {
    return run(async () => {
      const { count } = await prisma.device.updateMany({
        where: { id: deviceId, account_id: accountId, is_notifier: false },
        data: { avatar_key: avatarKey, avatar_uploaded_at: now },
      });
      return count > 0;
    });
  }

  saveInternal(
    deviceId: string,
    profile: SavedDeviceProfile | null,
    now: Date,
  ): Promise<boolean> {
    return run(() =>
      prisma.$transaction(async (tx) => {
        const device = await tx.device.findUnique({
          where: { id: deviceId },
          select: { type: true },
        });
        if (!device) return false;
        await tx.device.update({
          where: { id: deviceId },
          data: {
            profile_requested_at: null,
            profile_checked_at: now,
            ...(profile && {
              profile_name: profile.name,
              profile_about: profile.about,
            }),
          },
        });
        // Its own statement, guarded by the row: a photo the user uploaded,
        // even while this refresh ran, is never replaced.
        let photoKept = true;
        if (profile && profile.avatarKey !== undefined) {
          const { count } = await tx.device.updateMany({
            where: { id: deviceId, avatar_uploaded_at: null },
            data: { avatar_key: profile.avatarKey },
          });
          photoKept = count > 0 || profile.avatarKey === null;
        }
        const handle = profile?.handle;
        if (!handle) return photoKept;
        switch (device.type) {
          case "WHATSAPP":
            await tx.device.update({
              where: { id: deviceId },
              data: { identifier: handle },
            });
            break;
          case "WHATSAPP_OFFICIAL":
            await tx.device_whatsapp_official.updateMany({
              where: { device_id: deviceId },
              data: {
                display_phone_number: handle,
                ...(profile.name && { verified_name: profile.name }),
              },
            });
            break;
          case "INSTAGRAM":
            await tx.device_instagram.updateMany({
              where: { device_id: deviceId },
              data: { username: handle },
            });
            break;
        }
        return photoKept;
      }),
    );
  }

  endInternal(deviceId: string, now: Date): Promise<void> {
    return run(async () => {
      await prisma.device.updateMany({
        where: { id: deviceId },
        data: {
          profile_requested_at: null,
          profile_checked_at: now,
        },
      });
    });
  }
}
