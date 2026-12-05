import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { noTestDatabase } from "@test/database";
import {
  isDeletedChatRefusal,
  isInboundDropped,
  linkChatContact,
} from "./chat-contact";
import { sqlStateOf } from "./prisma/prisma-error-mapper";
import { inTransaction } from "./transaction";

type ChatData = {
  jid?: string;
  phone?: string;
  bsuid?: string;
  igsid?: string;
  username?: string;
  name?: string;
  is_group?: boolean;
  created_at?: Date;
};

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

  const chatOf = async (deviceId: string, data: ChatData) => {
    const device = await prisma.device.findUniqueOrThrow({
      where: { id: deviceId },
    });
    return (
      await prisma.chat.create({
        data: {
          account_id: accountId,
          device_id: deviceId,
          type: device.type,
          ...data,
        },
      })
    ).id;
  };
  /** The chat that stays, as the writers go on with it. */
  const keep = (
    chatId: string,
    options: { previousBsuid?: string | null } = {},
  ) => inTransaction((tx) => linkChatContact(tx, chatId, options));
  /** The contact of the chat that stays. */
  const link = async (
    chatId: string,
    options: { previousBsuid?: string | null } = {},
  ) =>
    (
      await prisma.chat.findUniqueOrThrow({
        where: { id: await keep(chatId, options) },
      })
    ).contact_id;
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
    const chat = await chatOf(device, {
      jid: "111@lid",
      phone: PHONE,
      name: "Ana",
    });

    const contactId = await link(chat);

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
    expect(await link(chat)).toBe(contactId);
    expect(await contacts()).toHaveLength(1);
  });

  it("stands in a name for a person whose channel gave none", async () => {
    const lid = await chatOf(await whatsapp(), { jid: "111@lid" });
    const ig = await chatOf(await instagram(), { username: "Ana.Lu" });

    await link(lid);
    await link(ig);

    expect((await contacts()).map((c) => c.name).sort()).toEqual([
      "",
      "@ana.lu",
    ]);
    await prisma.chat.update({ where: { id: lid }, data: { phone: PHONE } });
    await link(lid);
    expect(
      (
        await prisma.contact.findFirst({
          where: { id: (await contactOf(lid))! },
        })
      )?.name,
    ).toBe(`+${PHONE}`);
  });

  it("is one contact for the same person on two WhatsApp numbers", async () => {
    const first = await chatOf(await whatsapp(), {
      jid: "111@lid",
      phone: PHONE,
    });
    const byLid = await chatOf(await whatsapp(), { jid: "111@lid" });
    const byPhone = await chatOf(await whatsapp(), {
      jid: `${PHONE}@s.whatsapp.net`,
      phone: PHONE,
    });

    const contactId = await link(first);
    expect(await link(byLid)).toBe(contactId);
    expect(await link(byPhone)).toBe(contactId);
    expect(await contacts()).toHaveLength(1);
  });

  it("does not create a contact for a LID revealed after the phone", async () => {
    const device = await whatsapp();
    const chat = await chatOf(device, {
      jid: `${PHONE}@s.whatsapp.net`,
      phone: PHONE,
    });
    const contactId = await link(chat);
    // What `renameChat` does once WhatsApp shows the LID.
    await prisma.chat.update({ where: { id: chat }, data: { jid: "111@lid" } });

    expect(await link(chat)).toBe(contactId);
    expect(await contacts()).toHaveLength(1);
    expect(await identities(contactId!)).toEqual([
      "WHATSAPP_WEB:LID::111",
      `WHATSAPP_WEB:PHONE::${PHONE}`,
    ]);
  });

  it("scopes a BSUID to its official account, and finds the phone's contact", async () => {
    const web = await chatOf(await whatsapp(), {
      jid: "111@lid",
      phone: PHONE,
    });
    const cloud = await chatOf(await official(), {
      bsuid: "BR.1",
      phone: PHONE,
      name: "Ana B",
    });

    const contactId = await link(web);
    expect(await link(cloud)).toBe(contactId);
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
    const chat = await chatOf(await whatsapp(), {
      jid: `${PHONE}@s.whatsapp.net`,
      phone: PHONE,
      name: "ana",
    });

    expect(await link(chat)).toBe(imported.id);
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
    const lidChat = await chatOf(webDevice, { jid: "111@lid", name: "Ana" });
    const older = (await link(lidChat))!;
    const cloud = await chatOf(await official(), {
      bsuid: "BR.1",
      phone: PHONE,
    });
    const newer = (await link(cloud))!;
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
    await prisma.chat.update({
      where: { id: lidChat },
      data: { phone: PHONE },
    });
    expect(await link(lidChat)).toBe(older);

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
        chat_ids: [cloud],
        merged_chat_ids: [],
        trigger_chat_id: lidChat,
        channel: "WHATSAPP_WEB",
        email_dropped: false,
      }),
    ]);
    expect(audit[0]!.identity_ids).toHaveLength(2);
    expect(gone!.deleted_at).not.toBeNull();
    expect(gone!.identities).toEqual([]);
    expect(await contactOf(cloud)).toBe(older);
    // A later channel name does not replace a person's.
    await prisma.chat.update({
      where: { id: lidChat },
      data: { name: "Aninha" },
    });
    await link(lidChat);
    expect((await live())[0]!.name).toBe("Ana Paula");
  });

  it("joins two chats of one device that end on one contact", async () => {
    const device = await whatsapp();
    const byPhone = await chatOf(device, {
      jid: `${PHONE}@s.whatsapp.net`,
      phone: PHONE,
      created_at: at(0),
    });
    const byLid = await chatOf(device, { jid: "111@lid", created_at: at(1) });
    await link(byPhone);
    await link(byLid);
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
    const other = await chatOf(await whatsapp(), {
      jid: "111@lid",
      phone: PHONE,
    });
    const contactId = await link(other);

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
      phone: PHONE,
      contact_id: contactId,
      waiting_since: at(2),
      dismissed_at: at(2),
    });
    expect(chats[0]!.messages.map((m) => m.wa_message_id).sort()).toEqual([
      "a",
      "b",
    ]);
  });

  it("keeps the chat with the channel's key when the one being written joins it, and says so", async () => {
    const device = await whatsapp();
    const byLid = await chatOf(device, { jid: "111@lid" });
    await link(byLid);
    const byPhone = await chatOf(device, {
      jid: `${PHONE}@s.whatsapp.net`,
      phone: PHONE,
    });

    const [row] = await prisma.$queryRaw<
      { linked_contact_id: string; linked_chat_id: string }[]
    >`SELECT * FROM resolve_chat_contact(${byPhone}, '111', ${PHONE}, NULL, NULL, NULL, NULL)`;

    // The next message comes by the LID: its chat stays, and the writer of
    // the phone's chat goes on with it.
    expect(row!.linked_chat_id).toBe(byLid);
    const chats = await prisma.chat.findMany({ where: { device_id: device } });
    expect(chats.map((c) => [c.id, c.jid, c.phone, c.contact_id])).toEqual([
      [byLid, "111@lid", PHONE, row!.linked_contact_id],
    ]);
  });

  it("moves a phone that shows up with another LID to the new person", async () => {
    const first = await chatOf(await whatsapp(), {
      jid: "111@lid",
      phone: PHONE,
    });
    const before = (await link(first))!;
    const recycled = await chatOf(await whatsapp(), {
      jid: "222@lid",
      phone: PHONE,
    });

    const after = (await link(recycled))!;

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
    const chat = await chatOf(await official(), {
      bsuid: "BR.1",
      phone: PHONE,
    });
    const contactId = (await link(chat))!;
    await prisma.chat.update({ where: { id: chat }, data: { bsuid: "BR.2" } });

    expect(await link(chat, { previousBsuid: "BR.1" })).toBe(contactId);
    expect(await identities(contactId)).toEqual(
      [
        `WHATSAPP_CLOUD:PHONE::${PHONE}`,
        `WHATSAPP_CLOUD:BSUID:${officialAccountId}:BR.2`,
      ].sort(),
    );
  });

  it("joins the Instagram chat of a username to the one of its direct messages", async () => {
    const device = await instagram();
    const comments = await chatOf(device, { username: "Ana.Lu" });
    const direct = await chatOf(device, { igsid: "998877", name: "Ana" });
    await link(comments);
    await link(direct);
    expect(await live()).toHaveLength(2);

    await prisma.chat.update({
      where: { id: direct },
      data: { username: "ana.lu" },
    });
    const contactId = (await link(direct))!;

    expect(await live()).toHaveLength(1);
    expect(await identities(contactId)).toEqual([
      `INSTAGRAM:IGSID:${device}:998877`,
      "INSTAGRAM:IG_USERNAME::ana.lu",
    ]);
    const chats = await prisma.chat.findMany({ where: { device_id: device } });
    expect(chats.map((c) => c.id)).toEqual([direct]);
  });

  // Deleting is final (the user's decision, Etapa 4b): a conversation started
  // again gets a new contact, which takes the deleted one's identities.
  it("hands a deleted contact's identities to a new one, and leaves a group alone", async () => {
    const device = await whatsapp();
    const chat = await chatOf(device, { jid: "111@lid", phone: PHONE });
    const contactId = (await link(chat))!;
    await prisma.contact.update({
      where: { id: contactId },
      data: { deleted_at: new Date() },
    });

    const again = await chatOf(await whatsapp(), {
      jid: "111@lid",
      phone: PHONE,
    });
    const created = (await link(again))!;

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

    const group = await chatOf(device, { jid: "1203@g.us", is_group: true });
    expect(await link(group)).toBeNull();
    expect(await contactOf(group)).toBeNull();
    await expect(
      prisma.chat.update({
        where: { id: group },
        data: { contact_id: contactId },
      }),
    ).rejects.toThrow();
  });

  it("creates one contact for a new person written to on two numbers at once", async () => {
    const chats = await Promise.all([
      whatsapp().then((d) => chatOf(d, { jid: "111@lid", phone: PHONE })),
      whatsapp().then((d) =>
        chatOf(d, { jid: `${PHONE}@s.whatsapp.net`, phone: PHONE }),
      ),
      official().then((d) => chatOf(d, { bsuid: "BR.1", phone: PHONE })),
    ]);

    const linked = await Promise.all(chats.map((chat) => link(chat)));

    expect(new Set(linked).size).toBe(1);
    expect(await live()).toHaveLength(1);
    expect(await prisma.phone.count({ where: { account_id: accountId } })).toBe(
      1,
    );
  });
  it("never joins a username to a contact with another IGSID, on any Instagram account", async () => {
    const first = await chatOf(await instagram(), {
      igsid: "111",
      username: "ana.lu",
    });
    const before = (await link(first))!;
    const other = await chatOf(await instagram(), {
      igsid: "222",
      username: "ana.lu",
    });

    const after = (await link(other))!;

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
    const first = await chatOf(await official(), {
      bsuid: "BR.1",
      phone: PHONE,
    });
    const contactId = (await link(first))!;
    const second = await chatOf(await official(await officialAccount()), {
      bsuid: "BR.9",
      phone: PHONE,
    });

    // Meta gives each business its own BSUID for one person.
    expect(await link(second)).toBe(contactId);
    expect(await live()).toHaveLength(1);
  });

  it("never merges a deleted contact into a live one", async () => {
    const device = await whatsapp();
    const byLid = await chatOf(device, { jid: "111@lid" });
    const deleted = (await link(byLid))!;
    await prisma.contact.update({
      where: { id: deleted },
      data: { deleted_at: new Date() },
    });
    await prisma.chat.update({
      where: { id: byLid },
      data: { deleted_at: new Date() },
    });
    const byPhone = await chatOf(device, {
      jid: `${PHONE}@s.whatsapp.net`,
      phone: PHONE,
    });
    const live = (await link(byPhone))!;

    await expect(
      prisma.$executeRaw`SELECT merge_contacts(${deleted}, ${live}, NULL)`,
    ).rejects.toThrow();
    await expect(
      prisma.$executeRaw`SELECT merge_contacts(${live}, ${deleted}, NULL)`,
    ).rejects.toThrow();
  });

  it("links nothing for a deleted chat", async () => {
    const chat = await chatOf(await whatsapp(), { jid: "111@lid" });
    const contactId = (await link(chat))!;
    await prisma.chat.update({
      where: { id: chat },
      data: { deleted_at: new Date(), phone: PHONE },
    });

    expect(await keep(chat)).toBe(chat);
    expect(await contactOf(chat)).toBe(contactId);
    expect(await identities(contactId)).toEqual(["WHATSAPP_WEB:LID::111"]);
  });

  it("caps the channel's name at 120 characters, with no control characters", async () => {
    const chat = await chatOf(await whatsapp(), {
      jid: "111@lid",
      name: `\u0007Ana\nLu${"x".repeat(200)}`,
    });

    await link(chat);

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
    const chat = await chatOf(bare, { bsuid: "BR.1", phone: PHONE });

    expect(await keep(chat)).toBe(chat);
    expect(await contactOf(chat)).toBeNull();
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
      const a = await chatOf(await whatsapp(), { jid: "111@lid" });
      const b = await chatOf(await whatsapp(), { jid: "111@lid" });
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
    const lidChat = await chatOf(await whatsapp(), { jid: "111@lid" });
    const older = (await link(lidChat))!;
    const cloud = await chatOf(await official(), {
      bsuid: "BR.1",
      phone: PHONE,
    });
    const newer = (await link(cloud))!;
    await prisma.contact.update({
      where: { id: older },
      data: { email: "ana@x.com" },
    });
    await prisma.contact.update({
      where: { id: newer },
      data: { email: "ana.paula@y.com" },
    });

    await prisma.chat.update({
      where: { id: lidChat },
      data: { phone: PHONE },
    });
    expect(await link(lidChat)).toBe(older);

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
    const chat = await chatOf(await whatsapp(), {
      jid: "111@lid",
      phone: PHONE,
    });
    const deleted = (await link(chat))!;
    const other = (await link(
      await chatOf(await whatsapp(), { jid: "222@lid" }),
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

  it("refuses a message for a deleted chat with SQLSTATE PD001", async () => {
    const device = await whatsapp();
    const chat = await chatOf(device, { jid: "111@lid" });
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
