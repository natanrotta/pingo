import { randomUUID } from "node:crypto";
import { prisma } from "@core/database/prisma/prisma-client";
import { parsePhone } from "@modules/contacts/domain/value-object/phone";
import type { ContactFilter } from "@modules/contacts/domain/repository/contacts-repository.interface";
import { ErrorCodes } from "@shared/error/error-codes";
import { noTestDatabase } from "@test/database";
import { PrismaContactsRepository } from "./prisma-contacts.repository";
import { PrismaTagsRepository } from "./prisma-tags.repository";

/** A chat whose link throws, as a bad row would. */
const poison = vi.hoisted(() => ({ chatId: "" }));
vi.mock("@core/database/chat-contact", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@core/database/chat-contact")>();
  return {
    ...actual,
    resolveChatContact: (
      ...args: Parameters<typeof actual.resolveChatContact>
    ) => {
      if (args[1] === poison.chatId) throw new Error("boom");
      return actual.resolveChatContact(...args);
    },
  };
});

describe.skipIf(noTestDatabase)("Prisma contacts and tags (Postgres)", () => {
  const contacts = new PrismaContactsRepository();
  const tags = new PrismaTagsRepository();
  let accountId: string;
  let otherId: string;

  const all: ContactFilter = { tagMatch: "any", email: "any", limit: 50 };
  const create = (
    name: string,
    email: string | null,
    phone: string | null = null,
    tagIds: string[] = [],
    account = accountId,
  ) =>
    contacts.create({
      accountId: account,
      name,
      nameSource: "USER",
      email,
      phone: phone ? parsePhone(phone) : null,
      tagIds,
      source: "MANUAL",
    });
  const names = async (filter: Partial<ContactFilter>) =>
    (await contacts.list(accountId, { ...all, ...filter })).contacts.map(
      (contact) => contact.name,
    );

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "contacts" } }))
      .id;
    otherId = (await prisma.account.create({ data: { name: "other" } })).id;
  });

  afterEach(async () => {
    await prisma.account.deleteMany({
      where: { id: { in: [accountId, otherId] } },
    });
  });

  it("searches name, e-mail and any piece of the phone, folded", async () => {
    await create("João Silva", "joao@x.com", "(48) 99102-3381");
    await create("Maria", "maria@acme.com");
    await create("Alheio João", null, "48991023382", [], otherId);

    expect(await names({ search: "joao" })).toEqual(["João Silva"]);
    expect(await names({ search: "ACME" })).toEqual(["Maria"]);
    expect(await names({ search: "9910-23" })).toEqual(["João Silva"]);
    expect(await names({ search: "50%" })).toEqual([]);
  });

  it("filters by tags (any or all), e-mail and creation, with the total", async () => {
    const lead = await tags.create(accountId, { label: "Lead", color: "blue" });
    const vip = await tags.create(accountId, { label: "VIP", color: "red" });
    await create("Ana", "ana@x.com", null, [lead.id, vip.id]);
    await create("Bia", null, "48991023381", [lead.id]);
    await create("Caio", "caio@x.com");

    expect(await names({ tagIds: [lead.id, vip.id] })).toEqual(["Bia", "Ana"]);
    expect(await names({ tagIds: [lead.id, vip.id], tagMatch: "all" })).toEqual(
      ["Ana"],
    );
    expect(await names({ email: "without" })).toEqual(["Bia"]);
    expect(await names({ email: "with" })).toEqual(["Caio", "Ana"]);
    expect(await names({ createdFrom: new Date(Date.now() + 60_000) })).toEqual(
      [],
    );

    const page = await contacts.list(accountId, { ...all, tagIds: [lead.id] });
    expect(page.total).toBe(2);
    expect(page.contacts[0]?.toJSON().tags).toEqual([lead.toJSON()]);
    expect(
      (await tags.list(accountId)).map(({ tag, contactCount }) => [
        tag.label,
        contactCount,
      ]),
    ).toEqual([
      ["Lead", 2],
      ["VIP", 1],
    ]);
  });

  it("pages by keyset without skipping or repeating", async () => {
    for (const name of ["A", "B", "C", "D", "E"])
      await create(name, `${name.toLowerCase()}@x.com`);
    const seen: string[] = [];
    let after: ContactFilter["after"];
    do {
      const page = await contacts.list(accountId, { ...all, limit: 2, after });
      expect(page.total).toBe(5);
      seen.push(...page.contacts.map((contact) => contact.name));
      after = page.next ?? undefined;
    } while (after);
    expect(seen).toEqual(["E", "D", "C", "B", "A"]);
  });

  it("keeps an e-mail and a phone to one live contact", async () => {
    await create("Ana", "ana@x.com", "48991023381");
    await expect(create("Bia", "ana@x.com")).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_EMAIL_TAKEN,
    });
    await expect(
      create("Bia", "bia@x.com", "+55 48 99102-3381"),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_PHONE_TAKEN,
    });
    // Another account is another base.
    await expect(
      create("Ana", "ana@x.com", "48991023381", [], otherId),
    ).resolves.toBeTruthy();
  });

  it("lets one of two concurrent creates have a new phone", async () => {
    const results = await Promise.allSettled([
      create("Ana", "ana@x.com", "48991023381"),
      create("Bia", "bia@x.com", "48991023381"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: ErrorCodes.CONTACT_PHONE_TAKEN },
    });
  });

  it("gives a deleted contact's phone and e-mail to a new one", async () => {
    const ana = await create("Ana", "ana@x.com", "48991023381");
    expect(await contacts.softDelete(accountId, ana.id)).toBe(true);
    const bia = await create("Bia", "ana@x.com", "48991023381");
    expect(bia.phone?.e164).toBe("+5548991023381");
    expect(await prisma.phone.count({ where: { account_id: accountId } })).toBe(
      1,
    );

    // Brought back, Ana has her e-mail taken.
    await expect(
      contacts.update(accountId, ana.id, { revive: true }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_EMAIL_TAKEN });
  });

  it("changes the phone and the tags, dropping the old number", async () => {
    const lead = await tags.create(accountId, { label: "Lead", color: "blue" });
    const vip = await tags.create(accountId, { label: "VIP", color: "red" });
    const ana = await create("Ana", "ana@x.com", "48991023381", [lead.id]);

    const updated = await contacts.update(accountId, ana.id, {
      phone: parsePhone("+1 650 253 0000"),
      tagIds: [vip.id],
      addTagIds: [lead.id],
    });
    expect(updated?.toJSON()).toMatchObject({
      phone: { e164: "+16502530000", country: "US" },
      tags: [{ label: "Lead" }, { label: "VIP" }],
    });
    expect(
      await prisma.phone.findMany({
        where: { account_id: accountId },
        select: { e164: true },
      }),
    ).toEqual([{ e164: "+16502530000" }]);
    expect(await contacts.update(otherId, ana.id, { name: "X" })).toBeNull();
  });

  it("finds an import's contact: live by e-mail, by phone, then deleted", async () => {
    const ana = await create("Ana", "ana@x.com", "48991023381");
    expect(
      (await contacts.findForImport(accountId, "ana@x.com", null))?.id,
    ).toBe(ana.id);
    expect(
      (await contacts.findForImport(accountId, null, "+5548991023381"))?.id,
    ).toBe(ana.id);
    await contacts.softDelete(accountId, ana.id);
    const found = await contacts.findForImport(accountId, "ana@x.com", null);
    expect(found?.isDeleted).toBe(true);
    expect(await contacts.findForImport(otherId, "ana@x.com", null)).toBeNull();
  });

  it("never brings back a contact that merged into another", async () => {
    const bia = await create("Bia", "bia@x.com");
    const ana = await create("Ana", "ana@x.com");
    await prisma.contact.update({
      where: { id: ana.id },
      data: { merged_into_id: bia.id, deleted_at: new Date() },
    });
    expect(
      await contacts.findForImport(accountId, "ana@x.com", null),
    ).toBeNull();
  });

  it("tags and deletes in bulk the account's live contacts only", async () => {
    const lead = await tags.create(accountId, { label: "Lead", color: "blue" });
    const ana = await create("Ana", "ana@x.com");
    const bia = await create("Bia", "bia@x.com");
    const theirs = await create("Caio", "caio@x.com", null, [], otherId);
    const ids = [ana.id, bia.id, theirs.id];

    expect(await contacts.bulkTag(accountId, ids, "addTag", lead.id)).toBe(2);
    expect(await contacts.bulkTag(accountId, ids, "addTag", lead.id)).toBe(2);
    expect(
      await contacts.bulkTag(accountId, [ana.id], "removeTag", lead.id),
    ).toBe(1);
    expect(await contacts.bulkDelete(accountId, ids)).toBe(2);
    expect(await contacts.findById(otherId, theirs.id)).toBeTruthy();
  });

  it("keeps a label to one tag per account, whatever its case", async () => {
    const lead = await tags.create(accountId, { label: "Lead", color: "blue" });
    await expect(
      tags.create(accountId, { label: "LEAD", color: "red" }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_LABEL_TAKEN });
    const vip = await tags.create(accountId, { label: "VIP", color: "red" });
    await expect(
      tags.update(accountId, vip.id, { label: "lead" }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_LABEL_TAKEN });
    expect(await tags.update(otherId, vip.id, { color: "gray" })).toBeNull();

    const found = await tags.findOrCreateByLabels(
      accountId,
      ["lead", "Novo", "Outro"],
      "gray",
      1,
    );
    expect(found.map((tag) => tag.id)).toContain(lead.id);
    expect(found.map((tag) => tag.label).sort()).toEqual(["Lead", "Novo"]);
    expect(await tags.delete(otherId, lead.id)).toBe(false);
    expect(await tags.delete(accountId, lead.id)).toBe(true);
  });
});

describe.skipIf(noTestDatabase)("linkPendingChatsInternal (Postgres)", () => {
  const contacts = new PrismaContactsRepository();
  const PHONE = "5548991023381";
  // Only this spec's chats: they are dated after any other.
  const start = { createdAt: new Date("2099-12-31T00:00:00.000Z"), id: "" };
  const at = (n: number) => new Date(Date.UTC(2100, 0, 1, 12, 0, 0, n));
  let accountId: string;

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
  const chat = async (
    deviceId: string,
    data: { jid: string; phone?: string; name?: string; is_group?: boolean },
    n: number,
  ) =>
    (
      await prisma.chat.create({
        data: {
          account_id: accountId,
          device_id: deviceId,
          type: "WHATSAPP",
          created_at: at(n),
          ...data,
        },
      })
    ).id;
  let failed: string[] = [];
  /** Every page, as the loop walks them: how many got a contact in each. */
  const runAll = async (limit = 500) => {
    const pages: number[] = [];
    failed = [];
    let after: typeof start | null = start;
    while (after) {
      const page = await contacts.linkPendingChatsInternal(after, limit);
      pages.push(page.linked);
      failed.push(...page.failed);
      after = page.next;
    }
    return pages;
  };
  const live = () =>
    prisma.contact.findMany({
      where: { account_id: accountId, deleted_at: null },
      orderBy: { created_at: "asc" },
    });

  beforeEach(async () => {
    accountId = (await prisma.account.create({ data: { name: "links" } })).id;
  });

  afterEach(async () => {
    poison.chatId = "";
    await prisma.account.delete({ where: { id: accountId } });
  });

  it("links the chats written before contacts, once, joining one person's", async () => {
    const a = await whatsapp();
    const b = await whatsapp();
    await chat(a, { jid: "111@lid", phone: PHONE, name: "Ana" }, 5);
    const byPhone = await chat(
      b,
      { jid: `${PHONE}@s.whatsapp.net`, phone: PHONE },
      1,
    );
    const byLid = await chat(b, { jid: "111@lid" }, 2);
    await chat(a, { jid: "333@lid", name: "Bia" }, 4);
    const group = await chat(a, { jid: "1203@g.us", is_group: true }, 3);

    expect(await runAll()).toEqual([4]);

    const people = await prisma.chat.findMany({
      where: { account_id: accountId, is_group: false },
    });
    expect(people.every((row) => row.contact_id !== null)).toBe(true);
    // Device b's two chats of Ana became one: the LID's.
    expect(people.map((row) => row.id)).not.toContain(byPhone);
    expect(people.map((row) => row.id)).toContain(byLid);
    expect((await live()).map((c) => c.name)).toEqual(["Ana", "Bia"]);
    expect(
      (await prisma.chat.findUniqueOrThrow({ where: { id: group } }))
        .contact_id,
    ).toBeNull();

    const snapshot = await prisma.contact.findMany({
      where: { account_id: accountId },
      orderBy: { id: "asc" },
    });
    expect(await runAll()).toEqual([0]);
    expect(
      await prisma.contact.findMany({
        where: { account_id: accountId },
        orderBy: { id: "asc" },
      }),
    ).toEqual(snapshot);
  });

  it("does not bring back a contact the user deleted", async () => {
    const device = await whatsapp();
    const first = await chat(device, { jid: "111@lid" }, 1);
    await runAll();
    const { contact_id } = await prisma.chat.findUniqueOrThrow({
      where: { id: first },
    });
    await prisma.contact.update({
      where: { id: contact_id! },
      data: { deleted_at: new Date() },
    });
    // A connector of the previous version writes another chat of hers.
    const again = await chat(await whatsapp(), { jid: "111@lid" }, 2);

    await runAll();

    expect(
      (await prisma.chat.findUniqueOrThrow({ where: { id: again } }))
        .contact_id,
    ).toBe(contact_id);
    expect(await live()).toEqual([]);
  });

  it("walks thousands of chats in pages, each chat in its own transaction", async () => {
    const device = await whatsapp();
    await prisma.chat.createMany({
      data: Array.from({ length: 1_100 }, (_, n) => ({
        account_id: accountId,
        device_id: device,
        type: "WHATSAPP" as const,
        jid: `${1000 + n}@lid`,
        created_at: at(n),
      })),
    });

    expect(await runAll()).toEqual([500, 500, 100]);
    expect(
      await prisma.chat.count({
        where: { account_id: accountId, contact_id: null },
      }),
    ).toBe(0);
    expect(await live()).toHaveLength(1_100);
  }, 60_000);

  it("goes past a chat whose link throws, and tries it again the next round", async () => {
    const device = await whatsapp();
    poison.chatId = await chat(device, { jid: "111@lid" }, 1);
    const later = await chat(device, { jid: "222@lid" }, 2);

    expect(await runAll()).toEqual([1]);
    expect(failed).toEqual([poison.chatId]);
    expect(
      (await prisma.chat.findUniqueOrThrow({ where: { id: later } }))
        .contact_id,
    ).not.toBeNull();

    poison.chatId = "";
    expect(await runAll()).toEqual([1]);
    expect(failed).toEqual([]);
  });

  it("reads no chat with nothing to resolve, and counts only the ones that got a contact", async () => {
    const device = await whatsapp();
    const broadcast = await chat(device, { jid: "status@broadcast" }, 1);
    const newsletter = await chat(device, { jid: "120363@newsletter" }, 2);
    // An official number with no official account: read, never linked.
    const bare = await prisma.device.create({
      data: {
        account_id: accountId,
        type: "WHATSAPP_OFFICIAL",
        name: randomUUID(),
        signing_secret: "s",
      },
    });
    await prisma.chat.create({
      data: {
        account_id: accountId,
        device_id: bare.id,
        type: "WHATSAPP_OFFICIAL",
        bsuid: "BR.1",
        created_at: at(3),
      },
    });
    await chat(device, { jid: "111@lid" }, 4);

    expect(await runAll()).toEqual([1]);
    expect(failed).toEqual([]);
    const pending = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM chat
      WHERE account_id = ${accountId} AND contact_id IS NULL AND NOT is_group
        AND chat_person_key(type, jid, phone, bsuid, igsid, username)`;
    expect(pending.map((row) => row.id)).not.toEqual(
      expect.arrayContaining([broadcast]),
    );
    expect(pending.map((row) => row.id)).not.toEqual(
      expect.arrayContaining([newsletter]),
    );
    expect(pending).toHaveLength(1);
  });
});
