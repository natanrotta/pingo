import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { parsePhone } from "@modules/contacts/domain/value-object/phone";
import { ErrorCodes } from "@shared/error/error-codes";
import { UpdateContactUseCase } from "./update-contact.use-case";

describe("UpdateContactUseCase", () => {
  let tags: InMemoryTagsRepository;
  let contacts: InMemoryContactsRepository;
  let sut: UpdateContactUseCase;
  let id: string;

  beforeEach(async () => {
    tags = new InMemoryTagsRepository();
    contacts = new InMemoryContactsRepository(tags);
    sut = new UpdateContactUseCase(contacts, tags);
    ({ id } = await contacts.create({
      accountId: "a",
      name: "Ana",
      nameSource: "CHANNEL",
      email: "ana@example.com",
      phone: parsePhone("48991023381"),
      tagIds: [],
      source: "CHANNEL",
      origin: SYSTEM_ORIGIN,
    }));
  });

  it("renames the contact as the user's name", async () => {
    await sut.execute({
      accountId: "a",
      id,
      name: "Ana Souza",
      origin: SYSTEM_ORIGIN,
    });
    expect(contacts.rows.get(id)).toMatchObject({
      name: "Ana Souza",
      nameSource: "USER",
    });
  });

  it("changes the illustration and keeps the rest", async () => {
    const contact = await sut.execute({
      accountId: "a",
      id,
      avatarRef: "avatar-12",
      origin: SYSTEM_ORIGIN,
    });
    expect(contact).toMatchObject({
      avatarRef: "avatar-12",
      name: "Ana",
      email: "ana@example.com",
    });
  });

  it("keeps the channel's name when the name did not change", async () => {
    await sut.execute({
      accountId: "a",
      id,
      name: "Ana",
      origin: SYSTEM_ORIGIN,
    });
    expect(contacts.rows.get(id)?.nameSource).toBe("CHANNEL");
  });

  it("changes the phone, clears the e-mail and sets the tags", async () => {
    const [lead, vip] = [
      tags.seed({ accountId: "a" }),
      tags.seed({ accountId: "a" }),
    ];
    await sut.execute({
      accountId: "a",
      id,
      tagIds: [lead.id, vip.id],
      origin: SYSTEM_ORIGIN,
    });
    const contact = await sut.execute({
      accountId: "a",
      id,
      email: null,
      phone: { number: "+1 650 253 0000" },
      tagIds: [vip.id],
      origin: SYSTEM_ORIGIN,
    });
    expect(contact).toMatchObject({
      email: null,
      phone: { e164: "+16502530000", country: "US" },
      tags: [{ id: vip.id }],
    });
  });

  it("refuses to leave the contact with neither e-mail nor phone", async () => {
    await sut.execute({
      accountId: "a",
      id,
      phone: null,
      origin: SYSTEM_ORIGIN,
    });
    await expect(
      sut.execute({ accountId: "a", id, email: null, origin: SYSTEM_ORIGIN }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_NEEDS_EMAIL_OR_PHONE,
    });
  });

  it("refuses an impossible phone", async () => {
    await expect(
      sut.execute({
        accountId: "a",
        id,
        phone: { number: "1" },
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_INVALID_PHONE });
  });

  it("is 404 for another account's contact or a deleted one", async () => {
    await expect(
      sut.execute({ accountId: "b", id, name: "X", origin: SYSTEM_ORIGIN }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.CONTACT_NOT_FOUND,
    });
    await contacts.softDelete("a", id, SYSTEM_ORIGIN);
    await expect(
      sut.execute({ accountId: "a", id, name: "X", origin: SYSTEM_ORIGIN }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_NOT_FOUND });
  });

  it("refuses another account's tag", async () => {
    const theirs = tags.seed({ accountId: "b" });
    await expect(
      sut.execute({
        accountId: "a",
        id,
        tagIds: [theirs.id],
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_NOT_FOUND });
  });
});
