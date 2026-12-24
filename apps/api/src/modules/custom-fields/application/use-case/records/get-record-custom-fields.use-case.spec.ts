import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryRecordCustomFieldsRepository } from "@modules/custom-fields/test/in-memory-record-custom-fields.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetRecordCustomFieldsUseCase } from "./get-record-custom-fields.use-case";

describe("GetRecordCustomFieldsUseCase", () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const records = new InMemoryRecordCustomFieldsRepository(templates);
  const sut = new GetRecordCustomFieldsUseCase(records);
  const contact = { kind: "contact" as const, accountId: "a", id: "c1" };

  it("shows a deleted field only where it was answered, read only", async () => {
    const template = templates.seed({
      fields: [
        { id: "cpf" },
        { id: "rg", isDeleted: true },
        { id: "cnh", isDeleted: true },
      ],
    });
    records.addRecord(contact, [template.id], { rg: "123" });
    const { templates: shown } = await sut.execute(contact);
    expect(shown[0]?.fields).toMatchObject([
      { id: "cpf", value: null, isArchived: false },
      { id: "rg", value: "123", isArchived: true },
    ]);
  });

  it("does not find a record of another account, nor of the other kind", async () => {
    await expect(
      sut.execute({ ...contact, accountId: "b" }),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_NOT_FOUND });
    await expect(
      sut.execute({ ...contact, kind: "deal" }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
  });
});
