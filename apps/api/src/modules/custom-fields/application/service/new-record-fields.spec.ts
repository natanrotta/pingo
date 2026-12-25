import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { readNewRecordFields } from "./new-record-fields";

describe("readNewRecordFields", () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const template = templates.seed({
    fields: [
      { id: "cpf", label: "CPF", isRequired: true },
      { id: "age", label: "Idade", type: "NUMBER" },
      { id: "old", isRequired: true, isDeleted: true },
    ],
  });
  const read = (values: Record<string, string | null>, accountId = "a") =>
    readNewRecordFields(templates, accountId, {
      templateIds: [template.id],
      values,
    });

  it("ignores a deleted field, however required it was", async () => {
    await expect(read({ cpf: "1" })).resolves.toEqual({
      templateIds: [template.id],
      values: [{ fieldId: "cpf", value: "1" }],
    });
  });

  it.each([
    ["blank", { cpf: " " }, ErrorCodes.CUSTOM_FIELD_REQUIRED],
    [
      "of another type",
      { cpf: "1", age: "x" },
      ErrorCodes.CUSTOM_FIELD_VALUE_INVALID,
    ],
    [
      "of an unknown field",
      { cpf: "1", zip: "x" },
      ErrorCodes.CUSTOM_FIELD_NOT_FOUND,
    ],
    [
      "of a deleted field",
      { cpf: "1", old: "x" },
      ErrorCodes.CUSTOM_FIELD_NOT_FOUND,
    ],
  ])("refuses an answer %s", async (_name, values, code) => {
    await expect(read(values as Record<string, string>)).rejects.toMatchObject({
      code,
    });
  });

  it("refuses an archived template", async () => {
    const archived = templates.seed({ isArchived: true });
    await expect(
      readNewRecordFields(templates, "a", {
        templateIds: [archived.id],
        values: {},
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_ARCHIVED,
    });
  });

  it("does not know another account's template", async () => {
    await expect(read({ cpf: "1" }, "b")).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
    });
  });
});
