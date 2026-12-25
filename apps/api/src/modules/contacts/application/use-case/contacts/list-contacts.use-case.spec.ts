import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { parsePhone } from "@modules/contacts/domain/value-object/phone";
import { ListContactsUseCase } from "./list-contacts.use-case";

describe("ListContactsUseCase", () => {
  const tags = new InMemoryTagsRepository();
  const contacts = new InMemoryContactsRepository(tags);
  const sut = new ListContactsUseCase(contacts);
  const all = {
    accountId: "a",
    tagMatch: "any",
    email: "any",
    limit: 50,
  } as const;

  beforeAll(async () => {
    for (let i = 1; i <= 5; i += 1) {
      await contacts.create({
        accountId: "a",
        name: `Contato ${i}`,
        nameSource: "USER",
        email: i % 2 ? `c${i}@x.com` : null,
        phone: parsePhone(`4899102338${i}`),
        tagIds: [],
        source: "MANUAL",
        origin: SYSTEM_ORIGIN,
      });
    }
    await contacts.create({
      accountId: "b",
      name: "Alheio",
      nameSource: "USER",
      email: "z@x.com",
      phone: null,
      tagIds: [],
      source: "MANUAL",
      origin: SYSTEM_ORIGIN,
    });
  });

  it("pages the account's contacts, the newest first, with the total", async () => {
    const first = await sut.execute({ ...all, limit: 2 });
    expect(first.contacts.map((c) => c.name)).toEqual([
      "Contato 5",
      "Contato 4",
    ]);
    expect(first.total).toBe(5);
    expect(first.nextCursor).not.toBeNull();

    const last = await sut.execute({
      ...all,
      limit: 3,
      cursor: first.nextCursor ?? undefined,
    });
    expect(last.contacts.map((c) => c.name)).toEqual([
      "Contato 3",
      "Contato 2",
      "Contato 1",
    ]);
    expect(last.nextCursor).toBeNull();
  });

  it("rejects a continuation for another account or another filter", async () => {
    const first = await sut.execute({ ...all, limit: 1 });
    const cursor = first.nextCursor!;
    for (const changed of [
      { accountId: "b" },
      { search: "other" },
      { email: "with" as const },
    ]) {
      await expect(
        sut.execute({ ...all, ...changed, cursor }),
      ).rejects.toMatchObject({ statusCode: 400 });
    }
    const next = await sut.execute({
      ...all,
      cursor,
      includeTotal: false,
      limit: 1,
    });
    expect(next.contacts[0]?.id).not.toBe(first.contacts[0]?.id);
  });

  it("passes the filter on", async () => {
    const page = await sut.execute({ ...all, email: "without", search: "  " });
    expect(page.contacts.map((c) => c.name)).toEqual([
      "Contato 4",
      "Contato 2",
    ]);
    expect(page.total).toBe(2);
  });

  it("filters by the e-mail campaigns a contact was or was not in", async () => {
    const byName = new Map(
      [...contacts.rows.values()].map((row) => [row.name, row.id]),
    );
    const id = (name: string) => byName.get(name) as string;
    contacts.campaignRecipients.push(
      {
        accountId: "a",
        campaignId: "c1",
        contactId: id("Contato 1"),
        skipped: false,
        opened: true,
        clicked: true,
      },
      {
        accountId: "a",
        campaignId: "c2",
        contactId: id("Contato 1"),
        skipped: false,
        opened: true,
      },
      {
        accountId: "a",
        campaignId: "c1",
        contactId: id("Contato 3"),
        skipped: false,
      },
      // Skipped: never took part.
      {
        accountId: "a",
        campaignId: "c2",
        contactId: id("Contato 3"),
        skipped: true,
      },
      {
        accountId: "a",
        campaignId: "c1",
        contactId: id("Contato 5"),
        skipped: true,
      },
    );
    const names = async (campaigns: {
      participated?: string[];
      notParticipated?: string[];
      opened?: string[];
      clicked?: string[];
    }) =>
      (await sut.execute({ ...all, campaigns })).contacts.map((c) => c.name);

    expect(await names({ participated: ["c1"] })).toEqual([
      "Contato 3",
      "Contato 1",
    ]);
    // Every one of them.
    expect(await names({ participated: ["c1", "c2"] })).toEqual(["Contato 1"]);
    expect(await names({ notParticipated: ["c2"] })).toEqual([
      "Contato 5",
      "Contato 4",
      "Contato 3",
      "Contato 2",
    ]);
    expect(
      await names({ participated: ["c1"], notParticipated: ["c2"] }),
    ).toEqual(["Contato 3"]);
    expect(await names({ participated: ["unknown"] })).toEqual([]);
    expect(await names({ opened: ["c1", "c2"] })).toEqual(["Contato 1"]);
    expect(await names({ clicked: ["c1"] })).toEqual(["Contato 1"]);
    expect(await names({ clicked: ["c1", "c2"] })).toEqual([]);
  });

  it("refuses a cursor it did not make", async () => {
    await expect(sut.execute({ ...all, cursor: "nope" })).rejects.toMatchObject(
      {
        statusCode: 400,
      },
    );
  });
});
