import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { InMemoryEmailSuppressionsRepository } from "@modules/email-marketing/test/in-memory-email-suppressions.repository";
import { ContactsEmailAudience } from "./contacts-email-audience.provider";

describe("ContactsEmailAudience", () => {
  it("reads live contacts of the account through the contacts repository", async () => {
    const contacts = new InMemoryContactsRepository(
      new InMemoryTagsRepository(),
    );
    const ana = await contacts.create({
      accountId: "a",
      name: "Ana",
      nameSource: "USER",
      email: "ana@x.com",
      phone: null,
      tagIds: [],
      source: "MANUAL",
      origin: SYSTEM_ORIGIN,
    });
    const bia = await contacts.create({
      accountId: "a",
      name: "Bia",
      nameSource: "USER",
      email: null,
      phone: null,
      tagIds: [],
      source: "MANUAL",
      origin: SYSTEM_ORIGIN,
    });
    const gone = await contacts.create({
      accountId: "a",
      name: "Gone",
      nameSource: "USER",
      email: "gone@x.com",
      phone: null,
      tagIds: [],
      source: "MANUAL",
      origin: SYSTEM_ORIGIN,
    });
    await contacts.softDelete("a", gone.id, SYSTEM_ORIGIN);
    const sut = new ContactsEmailAudience(
      contacts,
      new InMemoryEmailSuppressionsRepository(),
    );

    expect(await sut.find("a", { contactIds: [ana.id, gone.id] }, 10)).toEqual([
      {
        id: ana.id,
        name: "Ana",
        email: "ana@x.com",
        emailUnsubscribed: false,
        phone: null,
      },
    ]);
    expect(
      (await sut.find("a", { tagMatch: "any" }, 10)).map((c) => c.name),
    ).toEqual(["Ana", "Bia"]);
    expect(await sut.find("a", { search: "bia", tagMatch: "any" }, 1)).toEqual([
      {
        id: bia.id,
        name: "Bia",
        email: null,
        emailUnsubscribed: false,
        phone: null,
      },
    ]);
    expect(await sut.find("b", { tagMatch: "any" }, 10)).toEqual([]);
    expect(await sut.find("a", { contactIds: [] }, 10)).toEqual([]);
    // The campaign filter of the contacts list goes through too.
    contacts.campaignRecipients.push({
      accountId: "a",
      campaignId: "c1",
      contactId: ana.id,
      skipped: false,
    });
    expect(
      (
        await sut.find(
          "a",
          { tagMatch: "any", campaigns: { notParticipated: ["c1"] } },
          10,
        )
      ).map((c) => c.name),
    ).toEqual(["Bia"]);
  });

  it("flags a contact whose address the account suppresses, in any case, only in that account", async () => {
    const contacts = new InMemoryContactsRepository(
      new InMemoryTagsRepository(),
    );
    const suppressions = new InMemoryEmailSuppressionsRepository();
    const create = (accountId: string, name: string) =>
      contacts.create({
        accountId,
        name,
        nameSource: "USER",
        email: "Ana@X.com",
        phone: null,
        tagIds: [],
        source: "MANUAL",
        origin: SYSTEM_ORIGIN,
      });
    const ana = await create("a", "Ana");
    const other = await create("b", "Ana B");
    await suppressions.suppressInternal("a", "ana@x.com", "unsubscribed", null);
    const sut = new ContactsEmailAudience(contacts, suppressions);

    expect(await sut.find("a", { contactIds: [ana.id] }, 1)).toEqual([
      {
        id: ana.id,
        name: "Ana",
        email: "Ana@X.com",
        emailUnsubscribed: true,
        phone: null,
      },
    ]);
    expect(
      (await sut.find("b", { contactIds: [other.id] }, 1))[0]
        ?.emailUnsubscribed,
    ).toBe(false);
    // Deleted and created again with the address: still suppressed.
    await contacts.softDelete("a", ana.id, SYSTEM_ORIGIN);
    const again = await create("a", "Ana de novo");
    expect(
      (await sut.find("a", { contactIds: [again.id] }, 1))[0]
        ?.emailUnsubscribed,
    ).toBe(true);
  });
});
