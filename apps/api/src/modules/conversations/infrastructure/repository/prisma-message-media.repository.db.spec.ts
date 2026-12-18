import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { addWhatsAppChat } from "@test/chats";
import { noTestDatabase, seedDevice, type SeededDevice } from "@test/database";
import { PrismaConversationsRepository } from "./prisma-conversations.repository";
import { PrismaMessageMediaRepository } from "./prisma-message-media.repository";

describe.skipIf(noTestDatabase)("PrismaMessageMediaRepository", () => {
  const sut = new PrismaMessageMediaRepository();
  let device: SeededDevice;
  let chatId: string;

  /** A person chat with its contact, as its writer leaves it. */
  const addPerson = async (deviceId: string, jid = `${randomUUID()}@lid`) =>
    (
      await addWhatsAppChat({ accountId: device.accountId, deviceId }, jid, {
        name: "Ana",
      })
    ).id;

  beforeEach(async () => {
    device = await seedDevice();
    chatId = await addPerson(device.deviceId);
  });
  afterEach(() => device.remove());

  /** As every writer of `message` does: a row with a file says that the file
   *  is pending. */
  const addMessage = (
    data: {
      hasMedia?: boolean;
      contentType?: "image" | "mention" | "text";
      content?: object;
      createdAt?: Date;
      mediaStatus?: "PENDING" | "NOT_STORED" | "STORED" | null;
      mediaKey?: string;
      mediaNextAt?: Date;
    } = {},
  ) => {
    const hasMedia = data.hasMedia ?? true;
    return prisma.message.create({
      data: {
        account_id: device.accountId,
        device_id: device.deviceId,
        chat_id: chatId,
        type: "INBOUND",
        content_type: data.contentType ?? "image",
        content: JSON.stringify(data.content ?? { media: {} }),
        raw: "{}",
        has_media: hasMedia,
        media_mime_type: hasMedia ? "image/jpeg" : null,
        media_status:
          data.mediaStatus === undefined
            ? hasMedia
              ? "PENDING"
              : null
            : data.mediaStatus,
        media_key: data.mediaKey ?? null,
        media_next_at: data.mediaNextAt ?? null,
        wa_message_id: randomUUID(),
        occurred_at: new Date(),
        ...(data.createdAt && { created_at: data.createdAt }),
      },
    });
  };

  const row = (id: string) =>
    prisma.message.findUniqueOrThrow({ where: { id } });
  const stored = (key = `media/${randomUUID()}`) => ({
    storageKey: key,
    sizeBytes: 1,
    mimeType: "image/jpeg",
  });
  const NOW = new Date("2026-12-03T12:00:00.000Z");
  const inMinutes = (minutes: number) =>
    new Date(NOW.getTime() + minutes * 60_000);
  /** The files of this spec's device that wait. */
  const claimMine = (now: Date, leaseUntil: Date = inMinutes(1)) =>
    sut.claimPendingInternal(device.deviceId, now, 10_000, leaseUntil);

  it("the file of a message is the message's: read by its id, only by its account", async () => {
    const message = await addMessage();
    const text = await addMessage({ hasMedia: false, contentType: "text" });

    expect(await sut.find("another-account", message.id)).toBeNull();
    expect(
      await sut.findByMessage(device.accountId, randomUUID(), message.id),
    ).toBeNull();
    expect(
      await sut.findByMessage("another-account", device.deviceId, message.id),
    ).toBeNull();
    const expected = {
      id: message.id,
      accountId: device.accountId,
      deviceId: device.deviceId,
      messageId: message.id,
      deviceType: "WHATSAPP",
      status: "pending",
      storageKey: null,
      mimeType: "image/jpeg",
    };
    expect(await sut.find(device.accountId, message.id)).toEqual(expected);
    expect(
      await sut.findByMessage(device.accountId, device.deviceId, message.id),
    ).toEqual(expected);
    expect(await sut.findInternal(message.id)).toEqual(expected);
    // A message without media has none.
    expect(await sut.find(device.accountId, text.id)).toBeNull();
    expect(await sut.findInternal(text.id)).toBeNull();
    expect(await sut.findInternal(randomUUID())).toBeNull();
  });

  it("goes from pending to stored once, and a settled one never changes", async () => {
    const message = await addMessage();
    const file = stored();
    expect(await sut.markStoredInternal(message.id, file)).toBe(true);
    expect(await row(message.id)).toMatchObject({
      media_status: "STORED",
      media_key: file.storageKey,
      media_size: 1,
      media_mime_type: "image/jpeg",
      media_next_at: null,
    });
    expect(await sut.find(device.accountId, message.id)).toMatchObject({
      status: "stored",
      storageKey: file.storageKey,
    });
    // A second copy of the same file is nobody's.
    expect(await sut.markStoredInternal(message.id, stored())).toBe(false);
    await sut.settleInternal(message.id, "FAILED");
    expect(await row(message.id)).toMatchObject({
      media_status: "STORED",
      media_key: file.storageKey,
    });
  });

  it.each(["UNAVAILABLE", "NOT_STORED", "FAILED"] as const)(
    "a pending one settles as %s, and is not taken again",
    async (status) => {
      const message = await addMessage({ mediaNextAt: inMinutes(-1) });
      await sut.settleInternal(message.id, status);
      expect(await row(message.id)).toMatchObject({
        media_status: status,
        media_key: null,
        media_next_at: null,
      });
      expect(await claimMine(NOW)).toEqual([]);
      expect(await sut.markStoredInternal(message.id, stored())).toBe(false);
    },
  );

  describe("the media job taking the files that wait", () => {
    it("takes each pending one of the device once, counting the attempt, hidden for the lease", async () => {
      const fresh = await addMessage();
      const again = await addMessage({ mediaNextAt: inMinutes(-1) });
      const later = await addMessage({ mediaNextAt: inMinutes(5) });
      await addMessage({ hasMedia: false, contentType: "text" });
      await addMessage({ mediaStatus: "STORED", mediaKey: "media/kept" });
      await addMessage({ mediaStatus: "NOT_STORED" });
      const before = await row(fresh.id);

      const claimed = await claimMine(NOW, inMinutes(1));
      expect(claimed).toHaveLength(2);
      expect(claimed).toEqual(
        expect.arrayContaining([
          { messageId: fresh.id, attempts: 1 },
          { messageId: again.id, attempts: 1 },
        ]),
      );
      const after = await row(fresh.id);
      expect(after).toMatchObject({
        media_status: "PENDING",
        media_attempts: 1,
        media_next_at: inMinutes(1),
      });
      // The time of a receipt is not the job's to change.
      expect(after.updated_at).toEqual(before.updated_at);

      // Its lease: nobody takes it before it ends (a process that died).
      expect(await claimMine(NOW)).toEqual([]);
      expect(await claimMine(inMinutes(1), inMinutes(2))).toEqual(
        expect.arrayContaining([
          { messageId: fresh.id, attempts: 2 },
          { messageId: again.id, attempts: 2 },
        ]),
      );
      expect((await row(later.id)).media_attempts).toBe(0);
    });

    it("two processes at once never take the same file", async () => {
      const messages = [];
      for (let index = 0; index < 6; index += 1) {
        messages.push(await addMessage());
      }
      const rounds = await Promise.all([
        claimMine(NOW),
        claimMine(NOW),
        claimMine(NOW),
      ]);
      const taken = rounds.flat().map(({ messageId }) => messageId);
      expect(taken.sort()).toEqual(messages.map(({ id }) => id).sort());
    });

    it("takes no more than it was asked for, the ones never tried first", async () => {
      const tried = await addMessage({
        mediaNextAt: new Date(Date.UTC(2000, 0, 1)),
      });
      const fresh = await addMessage();
      expect(
        await sut.claimPendingInternal(device.deviceId, NOW, 1, inMinutes(1)),
      ).toEqual([{ messageId: fresh.id, attempts: 1 }]);
      expect((await row(tried.id)).media_attempts).toBe(0);
    });

    it("takes only the device's own, and says which devices have some waiting", async () => {
      const mine = await addMessage({ mediaNextAt: inMinutes(5) });
      expect(
        await sut.claimPendingInternal(randomUUID(), NOW, 10, inMinutes(1)),
      ).toEqual([]);
      expect((await row(mine.id)).media_attempts).toBe(0);
      const devices = await sut.pendingDevicesInternal(10_000);
      expect(devices).toContainEqual({
        deviceId: device.deviceId,
        dueAt: inMinutes(5),
      });
    });
  });

  describe("a message that was deleted", () => {
    const deleted = { deleted_at: NOW, deleted_scope: "EVERYONE" } as const;
    /** Only the keys of this spec. */
    const release = async (keys: string[]) =>
      (await sut.releaseDeletedInternal(10_000)).filter((key) =>
        keys.includes(key),
      );

    it("has no file from then on, even before the daily task cleared it", async () => {
      const message = await addMessage();
      const file = stored();
      await sut.markStoredInternal(message.id, file);
      await prisma.message.update({
        where: { id: message.id },
        data: deleted,
      });
      expect(await sut.findInternal(message.id)).toMatchObject({
        status: "unavailable",
        storageKey: null,
      });
      expect(await sut.find(device.accountId, message.id)).toMatchObject({
        status: "unavailable",
        storageKey: null,
      });
    });

    it("gives its file to be deleted, once, and its row no longer names it", async () => {
      const message = await addMessage();
      const kept = await addMessage();
      const [file, other] = [stored(), stored()];
      await sut.markStoredInternal(message.id, file);
      await sut.markStoredInternal(kept.id, other);
      await prisma.message.update({
        where: { id: message.id },
        data: deleted,
      });

      const keys = [file.storageKey, other.storageKey];
      expect(await release(keys)).toEqual([file.storageKey]);
      expect(await row(message.id)).toMatchObject({
        media_status: "UNAVAILABLE",
        media_key: null,
        media_next_at: null,
      });
      expect(await release(keys)).toEqual([]);
      expect(await row(kept.id)).toMatchObject({
        media_status: "STORED",
        media_key: other.storageKey,
      });
    });

    it("deleted only in Pingo goes the same way", async () => {
      const conversations = new PrismaConversationsRepository();
      const message = await addMessage({ content: { text: "segredo" } });
      const file = stored();
      await sut.markStoredInternal(message.id, file);
      const deleteForMe = (
        accountId = device.accountId,
        deviceId = device.deviceId,
      ) => conversations.deleteForMe(accountId, deviceId, message.id, NOW);

      expect(await deleteForMe("another-account")).toBe("missing");
      expect(await deleteForMe(device.accountId, "another-device")).toBe(
        "missing",
      );
      expect(await deleteForMe()).toBe("deleted");
      expect(await deleteForMe()).toBe("already");

      expect(await row(message.id)).toMatchObject({
        content: "{}",
        content_type: "system",
        has_media: false,
        media_mime_type: null,
        raw: null,
        deleted_at: NOW,
        deleted_scope: "ME",
      });
      expect(await sut.findInternal(message.id)).toMatchObject({
        storageKey: null,
      });
      expect(await release([file.storageKey])).toEqual([file.storageKey]);
      expect((await row(message.id)).media_key).toBeNull();
    });

    it("keeps the file that another message still has: one sent again", async () => {
      const key = `media/${randomUUID()}`;
      const failed = await addMessage({ mediaStatus: "STORED", mediaKey: key });
      const again = await addMessage({ mediaStatus: "STORED", mediaKey: key });
      await prisma.message.update({ where: { id: failed.id }, data: deleted });

      expect(await release([key])).toEqual([]);
      expect((await row(failed.id)).media_key).toBeNull();
      expect((await row(again.id)).media_key).toBe(key);

      // The last one to go takes the file.
      await prisma.message.update({ where: { id: again.id }, data: deleted });
      expect(await release([key])).toEqual([key]);
    });

    it("continues past a full batch of shared files to lease an orphan", async () => {
      const shared = "media/" + randomUUID();
      const orphan = "media/" + randomUUID();
      const messages = [];
      for (let i = 0; i < 4; i++) {
        messages.push(
          await addMessage({ mediaStatus: "STORED", mediaKey: shared }),
        );
      }
      const ids = messages.map((m) => m.id).sort();
      // Keep one reference alive. The first two deleted rows share its key.
      await prisma.message.updateMany({
        where: { id: { in: ids.slice(0, 3) } },
        data: deleted,
      });
      await prisma.message.update({
        where: { id: ids[2]! },
        data: { media_key: orphan },
      });
      const batch = await sut.releaseDeletedInternal(2);
      expect(batch).not.toContain(shared);
      expect(batch).toContain(orphan);
      await sut.completeDeletionInternal(orphan);
    });

    it("two deleted at once with the same file give it once", async () => {
      const key = `media/${randomUUID()}`;
      for (let index = 0; index < 2; index += 1) {
        const message = await addMessage({
          mediaStatus: "STORED",
          mediaKey: key,
        });
        await prisma.message.update({
          where: { id: message.id },
          data: deleted,
        });
      }
      expect(await release([key])).toEqual([key]);
    });

    it("retains a claim after failure, retries, and acknowledges success", async () => {
      const message = await addMessage();
      const file = stored();
      const key = file.storageKey;
      await sut.markStoredInternal(message.id, file);
      await prisma.message.update({ where: { id: message.id }, data: deleted });
      expect(await release([key])).toEqual([key]);
      expect(await release([key])).toEqual([]);
      await prisma.media_deletion.update({
        where: { key },
        data: { next_at: new Date(0) },
      });
      expect(await release([key])).toEqual([key]);
      await sut.completeDeletionInternal(key);
      expect(
        await prisma.media_deletion.findUnique({ where: { key } }),
      ).toBeNull();
    });
    it("whose file still waited is settled, and never copied", async () => {
      const message = await addMessage();
      await prisma.message.update({
        where: { id: message.id },
        data: deleted,
      });
      expect(await sut.markStoredInternal(message.id, stored())).toBe(false);
      await sut.releaseDeletedInternal(10_000);
      expect(await row(message.id)).toMatchObject({
        media_status: "UNAVAILABLE",
        media_key: null,
      });
      expect(await claimMine(NOW)).toEqual([]);
    });
  });

  it("says whether a message of the account has a file", async () => {
    const key = `media/${randomUUID()}`;
    expect(await sut.isKeyUsed(device.accountId, key)).toBe(false);
    await addMessage({ mediaStatus: "STORED", mediaKey: key });
    expect(await sut.isKeyUsed(device.accountId, key)).toBe(true);
    expect(await sut.isKeyUsed("another-account", key)).toBe(false);
  });

  it("a file stored after its message went is nobody's", async () => {
    const message = await addMessage();
    await prisma.message.delete({ where: { id: message.id } });
    expect(await sut.markStoredInternal(message.id, stored())).toBe(false);
  });

  it("the photo goes on the contact, and a new one says which file it replaced", async () => {
    const now = new Date();
    expect(
      await sut.claimAvatarChecksInternal(
        device.deviceId,
        ["WHATSAPP"],
        now,
        now,
        10_000,
      ),
    ).toContain(chatId);
    expect(
      await sut.claimAvatarChecksInternal(
        device.deviceId,
        ["WHATSAPP"],
        now,
        now,
        10_000,
      ),
    ).not.toContain(chatId);
    expect(
      await sut.claimAvatarChecksInternal(device.deviceId, [], now, now, 10),
    ).toEqual([]);

    const first = `avatars/${randomUUID()}`;
    expect(await sut.setAvatarInternal(chatId, first, now)).toEqual({
      saved: true,
      replaced: null,
    });
    expect(await sut.findAvatar("another-account", chatId)).toBeNull();
    expect(await sut.findAvatar(device.accountId, chatId)).toMatchObject({
      storageKey: first,
    });
    // The same key again replaced nothing.
    expect(await sut.setAvatarInternal(chatId, first, now)).toEqual({
      saved: true,
      replaced: null,
    });
    const second = `avatars/${randomUUID()}`;
    expect(await sut.setAvatarInternal(chatId, second, now)).toEqual({
      saved: true,
      replaced: first,
    });
    expect(await sut.setAvatarInternal(chatId, null, now)).toEqual({
      saved: true,
      replaced: second,
    });
    expect(await sut.findAvatar(device.accountId, chatId)).toBeNull();
    expect(await sut.avatarTargetInternal(chatId)).toMatchObject({
      accountId: device.accountId,
      deviceType: "WHATSAPP",
      isGroup: false,
    });
  });

  it("empties the payload of an old message whose file is settled", async () => {
    const old = new Date(Date.UTC(2000, 0, 1));
    const settled = await addMessage({ createdAt: old });
    const pending = await addMessage({ createdAt: old });
    const text = await addMessage({
      hasMedia: false,
      contentType: "text",
      createdAt: old,
    });
    const recent = await addMessage({ hasMedia: false, contentType: "text" });
    await sut.markStoredInternal(settled.id, stored());
    await new PrismaConversationsRepository().clearRawInternal(
      new Date(Date.UTC(2000, 0, 2)),
    );
    const raw = async (id: string) => (await row(id)).raw;
    expect(await raw(settled.id)).toBeNull();
    expect(await raw(text.id)).toBeNull();
    expect(await raw(pending.id)).toBe("{}");
    expect(await raw(recent.id)).toBe("{}");
  });

  it("keeps the payload of a file too large to store: it is read live", async () => {
    const old = new Date(Date.UTC(2000, 0, 1));
    const large = await addMessage({ createdAt: old });
    await sut.settleInternal(large.id, "NOT_STORED");
    await new PrismaConversationsRepository().clearRawInternal(
      new Date(Date.UTC(2000, 0, 2)),
    );
    expect((await row(large.id)).raw).toBe("{}");
  });

  it("shows no photo of a deleted chat or of a deleted contact", async () => {
    const now = new Date();
    const chatGone = await addPerson(device.deviceId);
    const contactGone = await addPerson(device.deviceId);
    await sut.setAvatarInternal(chatGone, "avatars/a", now);
    await sut.setAvatarInternal(contactGone, "avatars/b", now);
    await prisma.chat.update({
      where: { id: chatGone },
      data: { deleted_at: now },
    });
    const { contact_id } = await prisma.chat.findUniqueOrThrow({
      where: { id: contactGone },
      select: { contact_id: true },
    });
    await prisma.contact.update({
      where: { id: contact_id! },
      data: { deleted_at: now },
    });

    expect(await sut.findAvatar(device.accountId, chatGone)).toBeNull();
    expect(await sut.findAvatar(device.accountId, contactGone)).toBeNull();
  });

  it("a group and a private chat keep their photo the same way", async () => {
    const group = await prisma.chat.create({
      data: {
        account_id: device.accountId,
        device_id: device.deviceId,
        jid: `${randomUUID()}@g.us`,
        name: "Time",
        is_group: true,
      },
    });
    const lone = { id: await addPerson(device.deviceId) };
    const now = new Date();
    expect(await sut.setAvatarInternal(group.id, "avatars/g", now)).toEqual({
      saved: true,
      replaced: null,
    });
    expect(await sut.setAvatarInternal(lone.id, "avatars/l", now)).toEqual({
      saved: true,
      replaced: null,
    });
    for (const [chat, key] of [
      [group, "avatars/g"],
      [lone, "avatars/l"],
    ] as const) {
      expect(await sut.findAvatar(device.accountId, chat.id)).toEqual({
        storageKey: key,
        checkedAt: now,
      });
    }
    expect(await sut.setAvatarInternal(randomUUID(), "avatars/x", now)).toEqual(
      { saved: false, replaced: null },
    );
    // Each key has one owner: the group's chat, the person's contact.
    expect(
      await prisma.chat.findUniqueOrThrow({
        where: { id: group.id },
        select: { avatar_key: true },
      }),
    ).toEqual({ avatar_key: "avatars/g" });
    const person = await prisma.chat.findUniqueOrThrow({
      where: { id: lone.id },
      select: { avatar_key: true, contact: { select: { avatar_key: true } } },
    });
    expect(person).toEqual({
      avatar_key: null,
      contact: { avatar_key: "avatars/l" },
    });
  });

  it("is one photo for a person on two numbers, checked once", async () => {
    const sibling = await prisma.device.create({
      data: {
        account_id: device.accountId,
        name: randomUUID(),
        whatsapp: { create: {} },
        signing_secret: "s",
      },
    });
    const jid = (await prisma.chat.findUniqueOrThrow({ where: { id: chatId } }))
      .jid!;
    const other = await addPerson(sibling.id, jid);
    const now = new Date();

    const claimed = (
      await sut.claimAvatarChecksInternal(
        device.deviceId,
        ["WHATSAPP"],
        now,
        now,
        10_000,
      )
    ).filter((id) => id === chatId || id === other);
    expect(claimed).toEqual([chatId]);
    // Checked once: the other number's device does not ask again.
    expect(
      await sut.claimAvatarChecksInternal(
        sibling.id,
        ["WHATSAPP"],
        now,
        now,
        10_000,
      ),
    ).not.toContain(other);

    await sut.setAvatarInternal(claimed[0]!, "avatars/ana", now);
    for (const id of [chatId, other]) {
      expect(await sut.findAvatar(device.accountId, id)).toEqual({
        storageKey: "avatars/ana",
        checkedAt: now,
      });
    }
  });

  it("leaves a contact with no chat of the device, and asks for its photo once one is linked", async () => {
    const phone = `55119${String(Date.now()).slice(-8)}`;
    const imported = await prisma.contact.create({
      data: {
        account_id: device.accountId,
        name: "Bia",
        source: "MANUAL",
        identities: {
          create: {
            channel: "WHATSAPP_WEB",
            identifier_type: "PHONE",
            external_id: phone,
          },
        },
      },
    });
    const now = new Date();
    const checkedAt = async () =>
      (
        await prisma.contact.findUniqueOrThrow({
          where: { id: imported.id },
          select: { avatar_checked_at: true },
        })
      ).avatar_checked_at;

    await sut.claimAvatarChecksInternal(
      device.deviceId,
      ["WHATSAPP"],
      now,
      now,
      10_000,
    );
    expect(await checkedAt()).toBeNull();

    const chat = await addPerson(device.deviceId, `${phone}@s.whatsapp.net`);
    expect(
      (await prisma.chat.findUniqueOrThrow({ where: { id: chat } })).contact_id,
    ).toBe(imported.id);
    expect(await checkedAt()).toBeNull();
    expect(
      await sut.claimAvatarChecksInternal(
        device.deviceId,
        ["WHATSAPP"],
        now,
        now,
        10_000,
      ),
    ).toContain(chat);
  });
});
