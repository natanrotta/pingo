import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetCustomFieldTemplateUseCase } from "./get-custom-field-template.use-case";

describe("GetCustomFieldTemplateUseCase", () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const sut = new GetCustomFieldTemplateUseCase(templates);
  const template = templates.seed({ fields: [{ id: "cpf" }] });

  it("reads it with how much it is used", async () => {
    templates.answers.set("cpf", 4);
    await expect(sut.execute("a", template.id)).resolves.toMatchObject({
      contactCount: 2,
      dealCount: 1,
      fields: [{ id: "cpf", answerCount: 4 }],
    });
  });

  it("does not find another account's", async () => {
    await expect(sut.execute("b", template.id)).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
    });
  });
});
