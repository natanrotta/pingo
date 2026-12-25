import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { CreateContactUseCase } from "./create-contact.use-case";

describe("CreateContactUseCase", () => {
  let tags: InMemoryTagsRepository;
  let contacts: InMemoryContactsRepository;
  let templates: InMemoryCustomFieldTemplatesRepository;
  let sut: CreateContactUseCase;

  beforeEach(() => {
    tags = new InMemoryTagsRepository();
    contacts = new InMemoryContactsRepository(tags);
    templates = new InMemoryCustomFieldTemplatesRepository();
    sut = new CreateContactUseCase(contacts, tags, templates);
  });

  it("creates a manual contact with its phone in E.164 and its tags", async () => {
    const lead = tags.seed({ accountId: "a", label: "Lead" });
    const contact = await sut.execute({
      accountId: "a",
      name: "Ana",
      email: "ana@example.com",
      phone: { number: "(48) 99102-3381" },
      tagIds: [lead.id],
      origin: SYSTEM_ORIGIN,
    });
    expect(contact).toMatchObject({
      name: "Ana",
      email: "ana@example.com",
      phone: { e164: "+5548991023381", country: "BR" },
      tags: [{ id: lead.id, label: "Lead" }],
      source: "MANUAL",
    });
  });

  it("refuses a contact with neither e-mail nor phone", async () => {
    await expect(
      sut.execute({ accountId: "a", name: "Ana", origin: SYSTEM_ORIGIN }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: ErrorCodes.CONTACT_NEEDS_EMAIL_OR_PHONE,
    });
  });

  it("refuses an impossible phone", async () => {
    await expect(
      sut.execute({
        accountId: "a",
        name: "Ana",
        phone: { number: "123" },
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: ErrorCodes.CONTACT_INVALID_PHONE,
    });
  });

  it("refuses an e-mail another live contact of the account has", async () => {
    await sut.execute({
      accountId: "a",
      name: "Ana",
      email: "x@y.com",
      origin: SYSTEM_ORIGIN,
    });
    await expect(
      sut.execute({
        accountId: "a",
        name: "Bia",
        email: "x@y.com",
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.CONTACT_EMAIL_TAKEN,
    });
    // Another account may have it.
    await expect(
      sut.execute({
        accountId: "b",
        name: "Bia",
        email: "x@y.com",
        origin: SYSTEM_ORIGIN,
      }),
    ).resolves.toMatchObject({ email: "x@y.com" });
  });

  it("takes the phone of a deleted contact", async () => {
    const phone = { number: "48991023381" };
    const first = await sut.execute({
      accountId: "a",
      name: "Ana",
      phone,
      origin: SYSTEM_ORIGIN,
    });
    await contacts.softDelete("a", first.id, SYSTEM_ORIGIN);
    await expect(
      sut.execute({
        accountId: "a",
        name: "Bia",
        phone,
        origin: SYSTEM_ORIGIN,
      }),
    ).resolves.toMatchObject({ phone: { e164: "+5548991023381" } });
  });

  it("refuses the phone of a live contact", async () => {
    const phone = { number: "48991023381" };
    await sut.execute({
      accountId: "a",
      name: "Ana",
      phone,
      origin: SYSTEM_ORIGIN,
    });
    await expect(
      sut.execute({
        accountId: "a",
        name: "Bia",
        phone,
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_PHONE_TAKEN });
  });

  it("creates it with the templates picked and their answers", async () => {
    const template = templates.seed({
      accountId: "a",
      fields: [{ id: "cpf", label: "CPF", isRequired: true }],
    });
    const create = vi.spyOn(contacts, "create");
    const input = { accountId: "a", name: "Ana", email: "ana@example.com" };
    await sut.execute({
      ...input,
      customFields: { templateIds: [template.id], values: { cpf: " 123 " } },
      origin: SYSTEM_ORIGIN,
    });
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        customFields: {
          templateIds: [template.id],
          values: [{ fieldId: "cpf", value: "123" }],
        },
      }),
    );
  });

  it("creates nothing while a required field is blank", async () => {
    const template = templates.seed({
      accountId: "a",
      fields: [{ id: "cpf", label: "CPF", isRequired: true }],
    });
    await expect(
      sut.execute({
        accountId: "a",
        name: "Ana",
        email: "ana@example.com",
        customFields: { templateIds: [template.id], values: {} },
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: ErrorCodes.CUSTOM_FIELD_REQUIRED,
      details: { fields: ["CPF"] },
    });
    expect(contacts.rows.size).toBe(0);
  });

  it("refuses another account's tag as not found", async () => {
    const theirs = tags.seed({ accountId: "b" });
    await expect(
      sut.execute({
        accountId: "a",
        name: "Ana",
        email: "ana@example.com",
        tagIds: [theirs.id],
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.TAG_NOT_FOUND,
    });
    expect(contacts.rows.size).toBe(0);
  });
});
