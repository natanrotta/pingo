import { prisma } from "@core/database/prisma/prisma-client";
import {
  noTestDatabase,
  seedDevice,
  seedOfficialDevice,
  type SeededDevice,
  type SeededOfficialDevice,
} from "@test/database";
import { PrismaDeviceProfilesRepository } from "./prisma-device-profiles.repository";

describe.skipIf(noTestDatabase)(
  "PrismaDeviceProfilesRepository (Postgres)",
  () => {
    const sut = new PrismaDeviceProfilesRepository();
    let device: SeededDevice;
    let official: SeededOfficialDevice;

    const row = (id: string) =>
      prisma.device.findUniqueOrThrow({ where: { id } });

    beforeEach(async () => {
      [device, official] = await Promise.all([
        seedDevice(),
        seedOfficialDevice(),
      ]);
      // Not due yet: the official one was refreshed after it became usable.
      await prisma.device.update({
        where: { id: official.deviceId },
        data: { profile_checked_at: new Date(Date.now() + 1000) },
      });
    });
    afterEach(async () => {
      await Promise.all([device.remove(), official.remove()]);
    });

    it("atomically replaces local photos and protects a manual upload from a late refresh", async () => {
      const { accountId, deviceId } = device;
      const now = new Date();
      const localPhoto = {
        data: Buffer.from("provider"),
        mimeType: "image/jpeg",
      };
      const profile = {
        name: null,
        about: null,
        handle: null,
        avatarKey: "db/first",
        localPhoto,
      };
      await sut.saveInternal(deviceId, profile, now);
      expect(
        await sut.readLocalAvatar(accountId, deviceId, "db/first"),
      ).toEqual(localPhoto);
      expect(
        await sut.readLocalAvatar(official.accountId, deviceId, "db/first"),
      ).toBeNull();
      const manual = { data: Buffer.from("manual"), mimeType: "image/png" };
      await sut.saveUploadedAvatar(accountId, deviceId, "db/mine", now, manual);
      expect(await sut.saveInternal(deviceId, profile, now)).toBe(false);
      expect(await sut.readLocalAvatar(accountId, deviceId, "db/mine")).toEqual(
        manual,
      );
      expect(
        await sut.readLocalAvatar(accountId, deviceId, "db/first"),
      ).toBeNull();
      await sut.saveUploadedAvatar(accountId, deviceId, "avatars/cloud", now);
      expect(
        await prisma.device_avatar.count({ where: { device_id: deviceId } }),
      ).toBe(0);
    });

    it("scopes the request and the photo by account (R1)", async () => {
      expect(
        await sut.request(official.accountId, device.deviceId, new Date()),
      ).toBe(false);
      expect((await row(device.deviceId)).profile_requested_at).toBeNull();
      expect(
        await sut.request(device.accountId, device.deviceId, new Date()),
      ).toBe(true);

      await prisma.device.update({
        where: { id: device.deviceId },
        data: { avatar_key: "avatars/a/d/device/v1" },
      });
      expect(await sut.findAvatarKey(device.accountId, device.deviceId)).toBe(
        "avatars/a/d/device/v1",
      );
      expect(
        await sut.findAvatarKey(official.accountId, device.deviceId),
      ).toBeNull();
    });

    it("saves the profile and the handle of each type, and ends the refresh", async () => {
      await sut.request(device.accountId, device.deviceId, new Date());
      const now = new Date();
      expect(
        await sut.saveInternal(
          device.deviceId,
          {
            name: "Loja",
            about: "Doces",
            handle: "5511988887777",
            avatarKey: "avatars/a/d/device/v2",
          },
          now,
        ),
      ).toBe(true);
      expect(await row(device.deviceId)).toMatchObject({
        profile_name: "Loja",
        profile_about: "Doces",
        identifier: "5511988887777",
        avatar_key: "avatars/a/d/device/v2",
        profile_requested_at: null,
        profile_checked_at: now,
      });

      // No photo key: the stored one stays.
      await sut.saveInternal(
        device.deviceId,
        { name: "Loja 2", about: null, handle: null, avatarKey: undefined },
        now,
      );
      expect(await row(device.deviceId)).toMatchObject({
        profile_name: "Loja 2",
        identifier: "5511988887777",
        avatar_key: "avatars/a/d/device/v2",
      });

      await sut.saveInternal(
        official.deviceId,
        {
          name: "Loja Oficial",
          about: null,
          handle: "+55 11 98888-7777",
          avatarKey: null,
        },
        now,
      );
      expect(
        await prisma.device_whatsapp_official.findUniqueOrThrow({
          where: { device_id: official.deviceId },
        }),
      ).toMatchObject({
        verified_name: "Loja Oficial",
        display_phone_number: "+55 11 98888-7777",
      });

      expect(await sut.saveInternal("gone", null, now)).toBe(false);
    });

    it("only replaces the upload that preceded the click and clears its manual flag", async () => {
      const { accountId, deviceId } = device;
      const first = new Date(1000);
      const second = new Date(3000);
      const photo = { mimeType: "image/png", data: Buffer.from("photo") };
      await sut.saveUploadedAvatar(accountId, deviceId, "db/old", first, photo);
      const profile = {
        name: null,
        about: null,
        handle: null,
        avatarKey: "db/channel",
        localPhoto: photo,
        replaceUploadedAt: first,
      };
      expect(await sut.saveInternal(deviceId, profile, new Date())).toBe(true);
      expect(await row(deviceId)).toMatchObject({
        avatar_key: "db/channel",
        avatar_uploaded_at: null,
      });
      await sut.saveUploadedAvatar(
        accountId,
        deviceId,
        "db/new",
        second,
        photo,
      );
      expect(await sut.saveInternal(deviceId, profile, new Date())).toBe(false);
      expect(await row(deviceId)).toMatchObject({
        avatar_key: "db/new",
        avatar_uploaded_at: second,
      });
    });

    it("stores an uploaded photo, scoped by account, that pairing preserves", async () => {
      const now = new Date();
      expect(
        await sut.saveUploadedAvatar(
          official.accountId,
          device.deviceId,
          `avatars/${device.deviceId}/theirs`,
          now,
        ),
      ).toBe(false);
      expect(
        await sut.saveUploadedAvatar(
          device.accountId,
          device.deviceId,
          `avatars/${device.deviceId}/mine`,
          now,
        ),
      ).toBe(true);
      expect(await row(device.deviceId)).toMatchObject({
        avatar_key: `avatars/${device.deviceId}/mine`,
        avatar_uploaded_at: now,
      });

      // The refresh saves the rest, and tells its photo was not stored.
      expect(
        await sut.saveInternal(
          device.deviceId,
          {
            name: "Loja",
            about: null,
            handle: null,
            avatarKey: `avatars/${device.deviceId}/provider`,
          },
          new Date(),
        ),
      ).toBe(false);
      expect(await row(device.deviceId)).toMatchObject({
        profile_name: "Loja",
        avatar_key: `avatars/${device.deviceId}/mine`,
      });
    });

    it("a failure ends the refresh and keeps the profile", async () => {
      await prisma.device.update({
        where: { id: device.deviceId },
        data: { profile_name: "Loja" },
      });
      await sut.request(device.accountId, device.deviceId, new Date());
      const failedAt = new Date();
      await sut.endInternal(device.deviceId, failedAt);
      expect(await row(device.deviceId)).toMatchObject({
        profile_name: "Loja",
        profile_requested_at: null,
        profile_checked_at: failedAt,
      });
      await expect(sut.endInternal("gone", failedAt)).resolves.toBeUndefined();
    });
  },
);
