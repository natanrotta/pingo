import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { noTestDatabase } from "@test/database";
import {
  isDeletedChatRefusal,
  isInboundDropped,
  linkWhatsAppChat,
  personChat,
  type PersonChatKeys,
} from "./chat-contact";
import { findChatPerson } from "./chat-person";
import { sqlStateOf } from "./prisma/prisma-error-mapper";
import { inTransaction } from "./transaction";

/** What a WhatsApp message says of its person, besides the chat's JID. */
type WhatsAppKeys = { phone?: string; name?: string };

const PHONE = "5548991023381";
const at = (minute: number): Date =>
  new Date(`2026-01-01T12:${String(minute).padStart(2, "0")}:00.000Z`);

describe.skipIf(noTestDatabase)("resolve_chat_contact (Postgres)", () => {
  let accountId: string;
  let officialAccountId: string;

  const whatsapp = async () =>
    (
      await prisma.device.create({
        data: {
          account_id: accountId,
          name: randomUUID(),
          whatsapp: { create: {} },
          signing_secret: "s",
        },
      })
    ).id;
  const official = async (scope = officialAccountId) =>
    (
      await prisma.device.create({
        data: {
          account_id: accountId,
          type: "WHATSAPP_OFFICIAL",
          name: randomUUID(),
          official: {
            create: {
              official_account_id: scope,
              phone_number_id: randomUUID(),
              display_phone_number: "+55 11 99999-0000",
            },
          },
          signing_secret: "s",
        },
      })
    ).id;
  const officialAccount = async () =>
    (
      await prisma.whatsapp_official_account.create({
        data: {
          account_id: accountId,
          waba_id: randomUUID(),
          token_encrypted: "sealed",
          token_checked_at: new Date(),
        },
      })
    ).id;
  const instagram = async () =>
    (
      await prisma.device.create({
        data: {
          account_id: accountId,
          type: "INSTAGRAM",
          name: randomUUID(),
          signing_secret: "s",
          instagram: {
            create: {
              instagram_id: randomUUID(),
              username: "loja",
              token_encrypted: "sealed",
              token_changed_at: new Date(),
            },
          },
        },
      })
    ).id;

  /** A WhatsApp person chat as its writer leaves it: written by its JID and
   *  linked in one transaction. Returns the chat that stays. */
  const whatsAppChat = (
    deviceId: string,
    jid: string,
    { created_at, ...keys }: WhatsAppKeys & { created_at?: Date } = {},
  ) =>
    inTransaction(async (tx) => {
      const chat = await tx.chat.create({
        data: { account_id: accountId, device_id: deviceId, jid, created_at },
      });
      return linkWhatsAppChat(tx, chat.id, keys);
    });
  /** What a later message of a WhatsApp chat says: the chat that stays. */
  const relink = (chatId: string, keys: WhatsAppKeys = {}) =>
    inTransaction((tx) => linkWhatsAppChat(tx, chatId, keys));
  /** An official or Instagram person's chat and contact (`person_chat`). */
  const personOf = (deviceId: string, keys: PersonChatKeys) =>
    inTransaction((tx) => personChat(tx, deviceId, keys));
  const group = async (deviceId: string, jid: string) =>
    (
      await prisma.chat.create({
        data: {
          account_id: accountId,
          device_id: deviceId,
          jid,
          is_group: true,
        },
      })
    ).id;
  const contactOf = async (chatId: string) =>
    (await prisma.chat.findUniqueOrThrow({ where: { id: chatId } })).contact_id;
  const contacts = () =>
    prisma.contact.findMany({
      where: { account_id: accountId },
      include: { identities: true, phone: true, tags: true },
      orderBy: { created_at: "asc" },
    });
  const live = async () =>
    (await contacts()).filter((contact) => contact.deleted_at === null);
  const identities = async (contactId: string) =>
    (
      await prisma.messaging_identity.findMany({
        where: { contact_id: contactId },
      })
    )
      .map(
        ({ channel, identifier_type, scope, external_id }) =>
          `${channel}:${identifier_type}:${scope}:${external_id}`,
      )
      .sort();

  beforeEach(async () => {
    accountId = (
      await prisma.account.create({ data: { name: "chat contact" } })
    ).id;
    officialAccountId = await officialAccount();
  });

  afterEach(async () => {
    await prisma.account.delete({ where: { id: accountId } });
  });

  it("creates the contact of a new person, with its identities and phone", async () => {
    const device = await whatsapp();
    const chat = await whatsAppChat(device, "111@lid", {
      phone: PHONE,
      name: "Ana",
    });

    const contactId = await contactOf(chat);

    const [contact] = await contacts();
    expect(contact).toMatchObject({
      id: contactId,
      name: "Ana",
      name_source: "CHANNEL",
      source: "CHANNEL",
      phone: {
        e164: `+${PHONE}`,
        country_code: "55",
        national_number: "48991023381",
      },
    });
    expect(contact!.identities.map((i) => i.display_name)).toEqual([
      "Ana",
      "Ana",
    ]);
    expect(await identities(contactId!)).toEqual([
      "WHATSAPP_WEB:LID::111",
      `WHATSAPP_WEB:PHONE::${PHONE}`,
    ]);
    expect(await contactOf(chat)).toBe(contactId);
    // Linking again changes nothing.
    expect(await relink(chat, { phone: PHONE, name: "Ana" })).toBe(chat);
    expect(await contactOf(chat)).toBe(contactId);
    expect(await contacts()).toHaveLength(1);
  });

  it("stands in a name for a person whose channel gave none", async () => {
    const lid = await whatsAppChat(await whatsapp(), "111@lid");
    await personOf(await instagram(), { username: "Ana.Lu" });

    expect((await contacts()).map((c) => c.name).sort()).toEqual([
      "",
      "@ana.lu",
    ]);
    await relink(lid, { phone: PHONE });
    expect(
      (
        await prisma.contact.findFirst({
          where: { id: (await contactOf(lid))! },
        })
      )?.name,
    ).toBe(`+${PHONE}`);
  });

  it("is one contact for the same person on two WhatsApp numbers", async () => {
    const first = await whatsAppChat(await whatsapp(), "111@lid", {
      phone: PHONE,
    });
    const byLid = await whatsAppChat(await whatsapp(), "111@lid");
    const byPhone = await whatsAppChat(
      await whatsapp(),
      `${PHONE}@s.whatsapp.net`,
      { phone: PHONE },
    );

    const contactId = await contactOf(first);
    expect(await contactOf(byLid)).toBe(contactId);
    expect(await contactOf(byPhone)).toBe(contactId);
    expect(await contacts()).toHaveLength(1);
  });

  it("does not create a contact for a LID revealed after the phone", async () => {
    const device = await whatsapp();
    const chat = await whatsAppChat(device, `${PHONE}@s.whatsapp.net`, {
      phone: PHONE,
    });
    const contactId = await contactOf(chat);
    // What `renameChat` does once WhatsApp shows the LID.
    await prisma.chat.update({ where: { id: chat }, data: { jid: "111@lid" } });

    expect(await relink(chat, { phone: PHONE })).toBe(chat);
    expect(await contactOf(chat)).toBe(contactId);
    expect(await contacts()).toHaveLength(1);
    expect(await identities(contactId!)).toEqual([
      "WHATSAPP_WEB:LID::111",
      `WHATSAPP_WEB:PHONE::${PHONE}`,
    ]);
  });

  it("scopes a BSUID to its official account, and finds the phone's contact", async () => {
    const web = await whatsAppChat(await whatsapp(), "111@lid", {
      phone: PHONE,
    });
    const contactId = await contactOf(web);

    const cloud = await personOf(await official(), {
      bsuid: "BR.1",
      phone: PHONE,
      name: "Ana B",
    });
    expect(cloud?.contactId).toBe(contactId);
    expect(await identities(contactId!)).toEqual(
      [
        "WHATSAPP_WEB:LID::111",
        `WHATSAPP_CLOUD:PHONE::${PHONE}`,
        `WHATSAPP_WEB:PHONE::${PHONE}`,
        `WHATSAPP_CLOUD:BSUID:${officialAccountId}:BR.1`,
      ].sort(),
    );
    expect((await contacts())[0]!.name).toBe("Ana B");
  });

  it("links the phone to the contact that was imported with it (pattern K)", async () => {
    const phone = await prisma.phone.create({
      data: {
        account_id: accountId,
        country_code: "55",
        national_number: "48991023381",
        e164: `+${PHONE}`,
      },
    });
    const imported = await prisma.contact.create({
      data: {
        account_id: accountId,
        name: "Cliente VIP",
        name_source: "USER",
        source: "MCP",
        phone_id: phone.id,
      },
    });
    const chat = await whatsAppChat(
      await whatsapp(),
      `${PHONE}@s.whatsapp.net`,
      { phone: PHONE, name: "ana" },
    );

    expect(await contactOf(chat)).toBe(imported.id);
    const [contact] = await contacts();
    // A name a person gave is never the channel's.
    expect(contact).toMatchObject({
      name: "Cliente VIP",
      source: "MCP",
      phone_id: phone.id,
    });
  });

  it("merges two contacts a channel shows to be one, keeping the older", async () => {
    const webDevice = await whatsapp();
    const lidChat = await whatsAppChat(webDevice, "111@lid", { name: "Ana" });
    const older = (await contactOf(lidChat))!;
    const cloud = (await personOf(await official(), {
      bsuid: "BR.1",
      phone: PHONE,
    }))!;
    const newer = cloud.contactId;
    const tag = await prisma.tag.create({
      data: { account_id: accountId, label: "VIP", color: "blue" },
    });
    await prisma.contact_tag.create({
      data: { account_id: accountId, contact_id: newer, tag_id: tag.id },
    });
    await prisma.contact.update({
      where: { id: newer },
      data: {
        name: "Ana Paula",
        name_source: "USER",
        email: "ana@x.com",
        avatar_key: "avatars/newer.jpg",
      },
    });
    expect(older).not.toBe(newer);

    // WhatsApp shows the phone of the LID.
    expect(await relink(lidChat, { phone: PHONE, name: "Ana" })).toBe(lidChat);
    expect(await contactOf(lidChat)).toBe(older);

    const [kept, gone] = await contacts();
    expect(kept).toMatchObject({
      id: older,
      name: "Ana Paula",
      name_source: "USER",
      email: "ana@x.com",
      avatar_key: "avatars/newer.jpg",
      deleted_at: null,
      phone: { e164: `+${PHONE}` },
    });
    expect(kept!.tags.map((t) => t.tag_id)).toEqual([tag.id]);
    expect(gone).toMatchObject({
      id: newer,
      merged_into_id: older,
      phone_id: null,
      avatar_key: null,
      tags: [],
    });
    // What moved, with ids only.
    const audit = await prisma.contact_merge.findMany({
      where: { account_id: accountId },
    });
    expect(audit).toEqual([
      expect.objectContaining({
        from_contact_id: newer,
        into_contact_id: older,
        chat_ids: [cloud.chatId],
        merged_chat_ids: [],
        trigger_chat_id: lidChat,
        channel: "WHATSAPP_WEB",
        email_dropped: false,
      }),
    ]);
    expect(audit[0]!.identity_ids).toHaveLength(2);
    expect(gone!.deleted_at).not.toBeNull();
    expect(gone!.identities).toEqual([]);
    expect(await contactOf(cloud.chatId)).toBe(older);
    // A later channel name does not replace a person's.
    await relink(lidChat, { phone: PHONE, name: "Aninha" });
    expect((await live())[0]!.name).toBe("Ana Paula");
  });

  it("joins two chats of one device that end on one contact", async () => {
    const device = await whatsapp();
    const byPhone = await whatsAppChat(device, `${PHONE}@s.whatsapp.net`, {
      phone: PHONE,
      created_at: at(0),
    });
    const byLid = await whatsAppChat(device, "111@lid", { created_at: at(1) });
    for (const [chatId, wa, minute] of [
      [byPhone, "a", 2],
      [byLid, "b", 3],
    ] as const) {
      await prisma.message.create({
        data: {
          account_id: accountId,
          device_id: device,
          chat_id: chatId,
          type: "INBOUND",
          content_type: "text",
          content: "{}",
          wa_message_id: wa,
          occurred_at: at(minute),
        },
      });
    }
    await prisma.chat.update({
      where: { id: byPhone },
      data: { waiting_since: at(2), dismissed_at: at(2) },
    });

    // Another number of the account learns that the LID has that phone.
    const other = await whatsAppChat(await whatsapp(), "111@lid", {
      phone: PHONE,
    });
    const contactId = await contactOf(other);

    expect(await live()).toHaveLength(1);
    const chats = await prisma.chat.findMany({
      where: { device_id: device },
      include: { messages: true },
    });
    // The one with the channel's own key stays.
    expect(chats).toHaveLength(1);
    expect(chats[0]).toMatchObject({
      id: byLid,
      jid: "111@lid",
      contact_id: contactId,
      waiting_since: at(2),
      dismissed_at: at(2),
    });
    expect(chats[0]!.messages.map((m) => m.wa_message_id).sort()).toEqual([
      "a",
      "b",
    ]);
    expect((await findChatPerson(prisma, byLid))?.phone).toBe(PHONE);
  });

  it("keeps the chat with the channel's key when the one being written joins it, and says so", async () => {
    const device = await whatsapp();
    const byLid = await whatsAppChat(device, "111@lid");

    const row = await inTransaction(async (tx) => {
      const byPhone = await tx.chat.create({
        data: {
          account_id: accountId,
          device_id: device,
          jid: `${PHONE}@s.whatsapp.net`,
        },
      });
      const [linked] = await tx.$queryRaw<
        { linked_contact_id: string; linked_chat_id: string }[]
      >`SELECT * FROM resolve_chat_contact(${byPhone.id}, '111', ${PHONE}, NULL, NULL, NULL, NULL)`;
      return linked;
    });

    // The next message comes by the LID: its chat stays, and the writer of
    // the phone's chat goes on with it.
    expect(row!.linked_chat_id).toBe(byLid);
    const chats = await prisma.chat.findMany({ where: { device_id: device } });
    expect(chats.map((c) => [c.id, c.jid, c.contact_id])).toEqual([
      [byLid, "111@lid", row!.linked_contact_id],
    ]);
  });

  it("moves a phone that shows up with another LID to the new person", async () => {
    const first = await whatsAppChat(await whatsapp(), "111@lid", {
      phone: PHONE,
    });
    const before = (await contactOf(first))!;

    const recycled = await whatsAppChat(await whatsapp(), "222@lid", {
      phone: PHONE,
    });
    const after = (await contactOf(recycled))!;

    expect(after).not.toBe(before);
    expect(await identities(before)).toEqual(["WHATSAPP_WEB:LID::111"]);
    expect(await identities(after)).toEqual([
      "WHATSAPP_WEB:LID::222",
      `WHATSAPP_WEB:PHONE::${PHONE}`,
    ]);
    // The number stays with who holds it in `phone`.
    const [old, fresh] = await contacts();
    expect(old!.phone?.e164).toBe(`+${PHONE}`);
    expect(fresh!.phone_id).toBeNull();
  });

  it("follows a BSUID that Meta says changed", async () => {
    const device = await official();
    const chat = (await personOf(device, { bsuid: "BR.1", phone: PHONE }))!;

    expect(
      await personOf(device, {
        bsuid: "BR.2",
        phone: PHONE,
        previousBsuid: "BR.1",
      }),
    ).toEqual(chat);
    const contactId = chat.contactId;
    expect(await identities(contactId)).toEqual(
      [
        `WHATSAPP_CLOUD:PHONE::${PHONE}`,
        `WHATSAPP_CLOUD:BSUID:${officialAccountId}:BR.2`,
      ].sort(),
    );
  });

  it("sends to the phone the channel said last, also when it said it again", async () => {
    const device = await official();
    const first = (await personOf(device, { bsuid: "BR.1", phone: PHONE }))!;
    const other = "5548988887777";
    await personOf(device, { bsuid: "BR.1", phone: other });
    expect((await findChatPerson(prisma, first.chatId))?.phone).toBe(other);

    // The older number is said again: it is the one to send to.
    expect(await personOf(device, { bsuid: "BR.1", phone: PHONE })).toEqual(
      first,
    );
    expect((await findChatPerson(prisma, first.chatId))?.phone).toBe(PHONE);
    expect(await identities(first.contactId)).toEqual(
      [
        `WHATSAPP_CLOUD:PHONE::${PHONE}`,
        `WHATSAPP_CLOUD:PHONE::${other}`,
        `WHATSAPP_CLOUD:BSUID:${officialAccountId}:BR.1`,
      ].sort(),
    );
    // Said again while it is the newest, it is not written.
    const before = await prisma.messaging_identity.findFirstOrThrow({
      where: { contact_id: first.contactId, external_id: PHONE },
    });
    await personOf(device, { bsuid: "BR.1", phone: PHONE });
    expect(
      (
        await prisma.messaging_identity.findFirstOrThrow({
          where: { id: before.id },
        })
      ).updated_at,
    ).toEqual(before.updated_at);
  });

  it("joins the Instagram chat of a username to the one of its direct messages", async () => {
    const device = await instagram();
    await personOf(device, { username: "Ana.Lu" });
    const direct = (await personOf(device, { igsid: "998877", name: "Ana" }))!;
    expect(await live()).toHaveLength(2);

    const joined = (await personOf(device, {
      igsid: "998877",
      username: "ana.lu",
    }))!;
    expect(joined.chatId).toBe(direct.chatId);
    const contactId = joined.contactId;

    expect(await live()).toHaveLength(1);
    expect(await identities(contactId)).toEqual([
      `INSTAGRAM:IGSID:${device}:998877`,
      "INSTAGRAM:IG_USERNAME::ana.lu",
    ]);
    const chats = await prisma.chat.findMany({ where: { device_id: device } });
    expect(chats.map((c) => c.id)).toEqual([direct.chatId]);
  });

  // Deleting is final (the user's decision, Etapa 4b): a conversation started
  // again gets a new contact, which takes the deleted one's identities.
  it("hands a deleted contact's identities to a new one, and leaves a group alone", async () => {
    const device = await whatsapp();
    const chat = await whatsAppChat(device, "111@lid", { phone: PHONE });
    const contactId = (await contactOf(chat))!;
    await prisma.contact.update({
      where: { id: contactId },
      data: { deleted_at: new Date() },
    });

    const again = await whatsAppChat(await whatsapp(), "111@lid", {
      phone: PHONE,
    });
    const created = (await contactOf(again))!;

    expect(created).not.toBe(contactId);
    expect((await live()).map((c) => c.id)).toEqual([created]);
    expect(await identities(created)).toEqual([
      "WHATSAPP_WEB:LID::111",
      `WHATSAPP_WEB:PHONE::${PHONE}`,
    ]);
    expect(await identities(contactId)).toEqual([]);
    // The deleted one gave its phone up too.
    const [gone, taken] = await Promise.all([
      prisma.contact.findUniqueOrThrow({ where: { id: contactId } }),
      prisma.contact.findUniqueOrThrow({ where: { id: created } }),
    ]);
    expect(gone.phone_id).toBeNull();
    expect(taken.phone_id).not.toBeNull();
    expect(
      await prisma.contact_merge.findMany({
        where: { account_id: accountId },
        select: { kind: true, from_contact_id: true, into_contact_id: true },
      }),
    ).toEqual([
      {
        kind: "HANDOVER",
        from_contact_id: contactId,
        into_contact_id: created,
      },
    ]);

    const groupChat = await group(device, "1203@g.us");
    expect(await relink(groupChat)).toBe(groupChat);
    expect(await contactOf(groupChat)).toBeNull();
    await expect(
      prisma.chat.update({
        where: { id: groupChat },
        data: { contact_id: contactId },
      }),
    ).rejects.toThrow();
  });

  it("creates one contact for a new person written to on two numbers at once", async () => {
    const [lid, phoneJid, cloud] = await Promise.all([
      whatsapp(),
      whatsapp(),
      official(),
    ]);

    const linked = await Promise.all([
      whatsAppChat(lid, "111@lid", { phone: PHONE }).then(contactOf),
      whatsAppChat(phoneJid, `${PHONE}@s.whatsapp.net`, {
        phone: PHONE,
      }).then(contactOf),
      personOf(cloud, { bsuid: "BR.1", phone: PHONE }).then(
        (found) => found?.contactId,
      ),
    ]);

    expect(new Set(linked).size).toBe(1);
    expect(await live()).toHaveLength(1);
    expect(await prisma.phone.count({ where: { account_id: accountId } })).toBe(
      1,
    );
  });
  it("never joins a username to a contact with another IGSID, on any Instagram account", async () => {
    const before = (await personOf(await instagram(), {
      igsid: "111",
      username: "ana.lu",
    }))!.contactId;

    const after = (await personOf(await instagram(), {
      igsid: "222",
      username: "ana.lu",
    }))!.contactId;

    expect(after).not.toBe(before);
    expect(await live()).toHaveLength(2);
    // The username went to who shows it now.
    expect((await identities(after)).sort()).toContain(
      "INSTAGRAM:IG_USERNAME::ana.lu",
    );
    expect(await identities(before)).not.toContain(
      "INSTAGRAM:IG_USERNAME::ana.lu",
    );
  });

  it("joins a phone to its contact when that one's BSUID is of another official account", async () => {
    const { contactId } = (await personOf(await official(), {
      bsuid: "BR.1",
      phone: PHONE,
    }))!;

    // Meta gives each business its own BSUID for one person.
    const second = await personOf(await official(await officialAccount()), {
      bsuid: "BR.9",
      phone: PHONE,
    });
    expect(second?.contactId).toBe(contactId);
    expect(await live()).toHaveLength(1);
  });

  it("never merges a deleted contact into a live one", async () => {
    const device = await whatsapp();
    const byLid = await whatsAppChat(device, "111@lid");
    const deleted = (await contactOf(byLid))!;
    await prisma.contact.update({
      where: { id: deleted },
      data: { deleted_at: new Date() },
    });
    await prisma.chat.update({
      where: { id: byLid },
      data: { deleted_at: new Date() },
    });
    const byPhone = await whatsAppChat(device, `${PHONE}@s.whatsapp.net`, {
      phone: PHONE,
    });
    const live = (await contactOf(byPhone))!;

    await expect(
      prisma.$executeRaw`SELECT merge_contacts(${deleted}, ${live}, NULL)`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`SELECT merge_contacts(${live}, ${deleted}, NULL)`,
    ).rejects.toThrow();
  });

  it("links nothing for a deleted chat", async () => {
    const chat = await whatsAppChat(await whatsapp(), "111@lid");
    const contactId = (await contactOf(chat))!;
    await prisma.chat.update({
      where: { id: chat },
      data: { deleted_at: new Date() },
    });

    expect(await relink(chat, { phone: PHONE })).toBe(chat);
    expect(await contactOf(chat)).toBe(contactId);
    expect(await identities(contactId)).toEqual(["WHATSAPP_WEB:LID::111"]);
  });

  it("caps the channel's name at 120 characters, with no control characters", async () => {
    await whatsAppChat(await whatsapp(), "111@lid", {
      name: `\u0007Ana\nLu${"x".repeat(200)}`,
    });

    const [contact] = await contacts();
    expect(contact!.name).toHaveLength(120);
    expect(contact!.name.startsWith("AnaLu")).toBe(true);
    expect(contact!.identities[0]!.display_name).toBe(contact!.name);
  });

  it("links nothing for an official chat whose number has no official account", async () => {
    const bare = (
      await prisma.device.create({
        data: {
          account_id: accountId,
          type: "WHATSAPP_OFFICIAL",
          name: randomUUID(),
          signing_secret: "s",
        },
      })
    ).id;
    expect(await personOf(bare, { bsuid: "BR.1", phone: PHONE })).toBeNull();
    expect(await prisma.chat.count({ where: { device_id: bare } })).toBe(0);
    expect(await contacts()).toEqual([]);
  });

  it("refuses to merge contacts of two accounts, or chats of two devices", async () => {
    const mine = await prisma.contact.create({
      data: {
        account_id: accountId,
        name: "A",
        name_source: "USER",
        source: "MANUAL",
      },
    });
    const other = await prisma.account.create({ data: { name: "other" } });
    try {
      const theirs = await prisma.contact.create({
        data: {
          account_id: other.id,
          name: "B",
          name_source: "USER",
          source: "MANUAL",
        },
      });
      await expect(
        prisma.$queryRaw`SELECT merge_contacts(${theirs.id}, ${mine.id}, NULL)`,
      ).rejects.toThrow();
      const a = await whatsAppChat(await whatsapp(), "111@lid");
      const b = await whatsAppChat(await whatsapp(), "111@lid");
      await expect(
        prisma.$queryRaw`SELECT merge_person_chats(${a}, ${b})`,
      ).rejects.toThrow();
      expect(await prisma.chat.count({ where: { id: { in: [a, b] } } })).toBe(
        2,
      );
    } finally {
      await prisma.account.delete({ where: { id: other.id } });
    }
  });

  it("keeps the e-mail of the contact that stays, and records that the other was dropped", async () => {
    const lidChat = await whatsAppChat(await whatsapp(), "111@lid");
    const older = (await contactOf(lidChat))!;
    const newer = (await personOf(await official(), {
      bsuid: "BR.1",
      phone: PHONE,
    }))!.contactId;
    await prisma.contact.update({
      where: { id: older },
      data: { email: "ana@x.com" },
    });
    await prisma.contact.update({
      where: { id: newer },
      data: { email: "ana.paula@y.com" },
    });

    await relink(lidChat, { phone: PHONE });
    expect(await contactOf(lidChat)).toBe(older);

    expect((await live()).map((c) => c.email)).toEqual(["ana@x.com"]);
    const [audit] = await prisma.contact_merge.findMany({
      where: { account_id: accountId },
    });
    expect(audit).toMatchObject({
      from_contact_id: newer,
      email_dropped: true,
    });
    expect(JSON.stringify(audit)).not.toContain("ana.paula");
  });

  // Inbound and resolve read one rule (person_live_contacts): a weak holder
  // with another strong identifier of the channel is not this person.
  it("drops what a deleted person sends with a phone that moved on, and hands nothing over", async () => {
    const chat = await whatsAppChat(await whatsapp(), "111@lid", {
      phone: PHONE,
    });
    const deleted = (await contactOf(chat))!;
    const other = (await contactOf(
      await whatsAppChat(await whatsapp(), "222@lid"),
    ))!;
    // The phone row went to the other contact; the deleted one keeps its PHONE identity.
    const { phone_id } = await prisma.contact.findUniqueOrThrow({
      where: { id: deleted },
    });
    await prisma.contact.update({
      where: { id: deleted },
      data: { phone_id: null, deleted_at: new Date() },
    });
    await prisma.contact.update({ where: { id: other }, data: { phone_id } });
    await prisma.chat.update({
      where: { id: chat },
      data: { deleted_at: new Date() },
    });

    const device = await whatsapp();
    const dropped = await inTransaction((tx) =>
      isInboundDropped(tx, device, {
        jid: "111@lid",
        lid: "111",
        phone: PHONE,
      }),
    );

    expect(dropped).toBe(true);
    expect(
      await prisma.contact_merge.count({ where: { account_id: accountId } }),
    ).toBe(0);
    expect(await identities(deleted)).toEqual([
      "WHATSAPP_WEB:LID::111",
      `WHATSAPP_WEB:PHONE::${PHONE}`,
    ]);
    expect(await identities(other)).toEqual(["WHATSAPP_WEB:LID::222"]);
  });

  // A WhatsApp writer and an official one of the same person share the key
  // of the person's phone. Each takes the keys before any row: the WhatsApp
  // one, holding nothing, waits for the official one, which merges the
  // WhatsApp chat's contact (the chat's row), commits, and lets it go on.
  // Before, the WhatsApp one locked its chat first: a deadlock.
  it("lets a WhatsApp and an official writer of one person wait for each other, not deadlock", async () => {
    const cloud = await official();
    // The official contact is the older: the merge moves the WhatsApp chat.
    const older = (await personOf(cloud, { bsuid: "BR.1" }))!;
    const waChat = await whatsAppChat(await whatsapp(), "111@lid", {
      phone: PHONE,
    });
    expect(await contactOf(waChat)).not.toBe(older.contactId);

    let waPid = 0;
    let keysHeld!: () => void;
    const held = new Promise<void>((resolve) => (keysHeld = resolve));
    const waitingForKeys = async () => {
      for (let tries = 0; tries < 200; tries++) {
        const [row] = await prisma.$queryRaw<{ waiting: boolean }[]>`
          SELECT wait_event_type = 'Lock' AS waiting
          FROM pg_stat_activity WHERE pid = ${waPid}`;
        if (row?.waiting) return;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      throw new Error("the WhatsApp writer never waited");
    };

    const officialWriter = prisma.$transaction(
      async (tx) => {
        // What `person_chat` takes first, held while the other one starts.
        await tx.$executeRaw`SELECT lock_person_keys(${accountId}, 'WHATSAPP_CLOUD',
          'BSUID', ${officialAccountId}, 'BR.1', NULL, 'PHONE', ${PHONE}, ${PHONE})`;
        keysHeld();
        await waitingForKeys();
        return tx.$queryRaw<{ linked_contact_id: string }[]>`
          SELECT linked_contact_id FROM person_chat(${cloud}, ${PHONE}, 'BR.1',
            NULL, NULL, NULL)`;
      },
      { timeout: 20_000 },
    );
    const whatsAppWriter = prisma.$transaction(
      async (tx) => {
        const [me] = await tx.$queryRaw<{ pid: number }[]>`
          SELECT pg_backend_pid() AS pid`;
        await held;
        waPid = me!.pid;
        return tx.$queryRaw<{ linked_contact_id: string }[]>`
          SELECT linked_contact_id FROM link_whatsapp_chat(${waChat}, ${PHONE}, NULL)`;
      },
      { timeout: 20_000 },
    );

    const [[merged], [linked]] = await Promise.all([
      officialWriter,
      whatsAppWriter,
    ]);
    expect(merged!.linked_contact_id).toBe(older.contactId);
    expect(linked!.linked_contact_id).toBe(older.contactId);
    expect(await contactOf(waChat)).toBe(older.contactId);
    expect(await live()).toHaveLength(1);
  });

  it("refuses a message for a deleted chat with SQLSTATE PD001", async () => {
    const device = await whatsapp();
    const chat = await whatsAppChat(device, "111@lid");
    await prisma.chat.update({
      where: { id: chat },
      data: { deleted_at: new Date() },
    });

    const error = await prisma.message
      .create({
        data: {
          account_id: accountId,
          device_id: device,
          chat_id: chat,
          type: "INBOUND",
          content_type: "text",
          content: "oi",
          occurred_at: new Date(),
        },
      })
      .then(
        () => null,
        (cause: unknown) => cause,
      );

    expect(error).not.toBeNull();
    expect(sqlStateOf(error)).toBe("PD001");
    expect(isDeletedChatRefusal(error)).toBe(true);
    // Read by the code, not by the text.
    expect(
      isDeletedChatRefusal(
        Object.assign(new Error("other words"), {
          name: "DriverAdapterError",
          cause: { originalCode: "PD001" },
        }),
      ),
    ).toBe(true);
    expect(isDeletedChatRefusal(new Error("duplicate key"))).toBe(false);
  });
});
