import { prisma } from "@core/database/prisma/prisma-client";
import { addPersonChat, addWhatsAppChat } from "@test/chats";
import {
  noTestDatabase,
  seedDevice,
  type SeededDevice,
  seedOfficialDevice,
} from "@test/database";
import { inTransaction } from "./transaction";

// Who the person is lives on the contact (contacts, Etapa 4c): the schema says
// so, not only the code (`chat-identity-reads.spec.ts` guards the code).
describe.skipIf(noTestDatabase)("the chat's columns (Postgres)", () => {
  let device: SeededDevice;
  let official: SeededDevice;

  beforeAll(async () => {
    device = await seedDevice();
    official = await seedOfficialDevice();
  });

  afterAll(async () => {
    await device.remove();
    await official.remove();
  });

  it("has none that says who the person is, nor their indexes", async () => {
    const columns = await prisma.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = current_schema() AND table_name = 'chat'
        AND column_name IN ('phone', 'bsuid', 'igsid', 'username')`;
    expect(columns).toEqual([]);

    const indexes = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = current_schema() AND tablename = 'chat'
        AND indexname IN ('chat_search_idx', 'chat_official_phone_key',
          'chat_instagram_username_key', 'chat_instagram_username_idx',
          'chat_device_id_bsuid_key', 'chat_device_id_igsid_key',
          'chat_device_id_phone_idx')`;
    expect(indexes).toEqual([]);
    // What a group's name is searched by stays.
    const [group] = await prisma.$queryRaw<{ indexname: string }[]>`
      SELECT indexname FROM pg_indexes
      WHERE schemaname = current_schema() AND indexname = 'chat_group_search_idx'`;
    expect(group).toBeDefined();
  });

  it("refuses a name or a photo on a person's chat", async () => {
    const chat = await addWhatsAppChat(device, "111@lid");
    for (const data of [
      { name: "Ana" },
      { avatar_key: "avatars/a.jpg" },
      { avatar_checked_at: new Date() },
    ]) {
      await expect(
        prisma.chat.update({ where: { id: chat.id }, data }),
      ).rejects.toThrow(/chat_group_only_chk/);
    }
  });

  it("refuses a JID on an official chat, and a WhatsApp chat without one", async () => {
    const chat = await addPersonChat(official.deviceId, {
      phone: "5511999990000",
    });
    await expect(
      prisma.chat.update({ where: { id: chat.id }, data: { jid: "1@lid" } }),
    ).rejects.toThrow(/chat_identity_chk/);
    await expect(
      prisma.chat.create({
        data: {
          account_id: device.accountId,
          device_id: device.deviceId,
          jid: null,
          is_group: true,
        },
      }),
    ).rejects.toThrow(/chat_identity_chk/);
  });

  it("refuses, at the commit, a person's chat with no contact", async () => {
    await expect(
      inTransaction((tx) =>
        tx.chat.create({
          data: {
            account_id: device.accountId,
            device_id: device.deviceId,
            jid: "222@lid",
          },
        }),
      ),
    ).rejects.toThrow(/a person chat has no contact/);
    expect(
      await prisma.chat.count({
        where: { device_id: device.deviceId, jid: "222@lid" },
      }),
    ).toBe(0);
    // A group has none, and is written alone.
    const group = await prisma.chat.create({
      data: {
        account_id: device.accountId,
        device_id: device.deviceId,
        jid: "1203@g.us",
        is_group: true,
      },
    });
    expect(group.contact_id).toBeNull();
  });
});
