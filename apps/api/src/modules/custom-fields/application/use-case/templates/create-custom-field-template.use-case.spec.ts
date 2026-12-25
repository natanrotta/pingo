import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import {
  type CreateCustomFieldTemplateInput,
  CreateCustomFieldTemplateUseCase,
} from "./create-custom-field-template.use-case";

describe("CreateCustomFieldTemplateUseCase", () => {
  let sut: CreateCustomFieldTemplateUseCase;
  const input: CreateCustomFieldTemplateInput = {
    accountId: "a",
    name: "Dados",
    description: null,
    appliesToContacts: true,
    appliesToDeals: false,
    fields: [
      {
        label: "Idade",
        type: "NUMBER",
        options: [],
        isRequired: true,
        defaultValue: 18,
      },
    ],
  };

  beforeEach(() => {
    sut = new CreateCustomFieldTemplateUseCase(
      new InMemoryCustomFieldTemplatesRepository(),
    );
  });

  it("creates it with its fields, unused", async () => {
    await expect(sut.execute(input)).resolves.toMatchObject({
      name: "Dados",
      appliesToContacts: true,
      contactCount: 0,
      fields: [{ label: "Idade", defaultValue: 18, answerCount: 0 }],
    });
  });

  it("refuses a name taken in the account, whatever its case", async () => {
    await sut.execute(input);
    await expect(
      sut.execute({ ...input, name: "DADOS" }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NAME_TAKEN,
    });
    await expect(
      sut.execute({ ...input, accountId: "b" }),
    ).resolves.toBeDefined();
  });
});
