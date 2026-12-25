import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryRecordCustomFieldsRepository } from "@modules/custom-fields/test/in-memory-record-custom-fields.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { SaveCustomFieldValuesUseCase } from "./save-custom-field-values.use-case";

describe("SaveCustomFieldValuesUseCase", () => {
  const contact = { kind: "contact" as const, accountId: "a", id: "c1" };
  let records: InMemoryRecordCustomFieldsRepository;
  let sut: SaveCustomFieldValuesUseCase;

  beforeEach(() => {
    const templates = new InMemoryCustomFieldTemplatesRepository();
    records = new InMemoryRecordCustomFieldsRepository(templates);
    sut = new SaveCustomFieldValuesUseCase(records);
    const linked = templates.seed({
      fields: [
        { id: "cpf", isRequired: true },
        { id: "age", label: "Idade", type: "NUMBER" },
        {
          id: "plan",
          type: "OPTION",
          options: [{ id: "old", label: "Old", isArchived: true }],
        },
      ],
    });
    templates.seed({ fields: [{ id: "elsewhere" }] });
    records.addRecord(contact, [linked.id], { cpf: "1", age: 3, plan: "old" });
  });

  const stored = async () =>
    Object.fromEntries((await records.find(contact))!.values);

  it("changes only the answers it names, and may blank a required one", async () => {
    await sut.execute(
      contact,
      { values: { cpf: null, plan: "old" } },
      SYSTEM_ORIGIN,
    );
    expect(await stored()).toEqual({ age: 3, plan: "old" });
  });

  it("writes nothing when one answer does not fit", async () => {
    await expect(
      sut.execute(contact, { values: { cpf: "2", age: "x" } }, SYSTEM_ORIGIN),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: ErrorCodes.CUSTOM_FIELD_VALUE_INVALID,
      details: { fields: ["Idade"] },
    });
    expect(await stored()).toMatchObject({ cpf: "1" });
  });

  it("refuses a field of a template that is not linked", async () => {
    await expect(
      sut.execute(contact, { values: { elsewhere: "x" } }, SYSTEM_ORIGIN),
    ).rejects.toMatchObject({ code: ErrorCodes.CUSTOM_FIELD_NOT_FOUND });
  });

  it("does not find a contact of another account", async () => {
    await expect(
      sut.execute(
        { ...contact, accountId: "b" },
        { values: {} },
        SYSTEM_ORIGIN,
      ),
    ).rejects.toMatchObject({ code: ErrorCodes.CONTACT_NOT_FOUND });
  });
});
