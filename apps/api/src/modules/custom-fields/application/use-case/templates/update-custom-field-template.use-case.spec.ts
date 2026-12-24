import type { CustomFieldTemplate } from "@modules/custom-fields/domain/entity/custom-field-template.entity";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import {
  type UpdateCustomFieldTemplateInput,
  UpdateCustomFieldTemplateUseCase,
} from "./update-custom-field-template.use-case";

describe("UpdateCustomFieldTemplateUseCase", () => {
  let templates: InMemoryCustomFieldTemplatesRepository;
  let template: CustomFieldTemplate;
  let sut: UpdateCustomFieldTemplateUseCase;

  const field = {
    id: "cpf",
    label: "CPF",
    type: "TEXT" as const,
    options: [],
    isRequired: false,
    defaultValue: null,
  };
  const input = (
    overrides: Partial<UpdateCustomFieldTemplateInput> = {},
  ): UpdateCustomFieldTemplateInput => ({
    accountId: "a",
    id: template.id,
    updatedAt: template.updatedAt,
    name: "Novo nome",
    description: null,
    appliesToContacts: false,
    appliesToDeals: true,
    fields: [field],
    ...overrides,
  });

  beforeEach(() => {
    templates = new InMemoryCustomFieldTemplatesRepository();
    template = templates.seed({ fields: [{ id: "cpf" }, { id: "rg" }] });
    sut = new UpdateCustomFieldTemplateUseCase(templates);
  });

  it("saves the whole template: a field left out is deleted", async () => {
    const saved = await sut.execute(input());
    expect(saved).toMatchObject({ name: "Novo nome", appliesToDeals: true });
    expect(saved.fields.map(({ id }) => id)).toEqual(["cpf"]);
    const [stored] = await templates.findByIds("a", [template.id]);
    expect(stored?.allFields.find(({ id }) => id === "rg")?.isDeleted).toBe(
      true,
    );
  });

  it("refuses to save over a version the user did not read", async () => {
    await sut.execute(input());
    await expect(sut.execute(input())).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_CHANGED,
    });
  });

  it("keeps the type of a field with answers", async () => {
    const retyped = input({ fields: [{ ...field, type: "NUMBER" }] });
    templates.answers.set("cpf", 1);
    await expect(sut.execute(retyped)).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_TYPE_LOCKED,
    });
    templates.answers.clear();
    await expect(sut.execute(retyped)).resolves.toMatchObject({
      fields: [{ type: "NUMBER" }],
    });
  });

  it("does not find another account's", async () => {
    await expect(sut.execute(input({ accountId: "b" }))).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
    });
  });
});
