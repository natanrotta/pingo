import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { DeleteCustomFieldTemplateUseCase } from "./delete-custom-field-template.use-case";

it("deletes a template of the account, once", async () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const { id } = templates.seed();
  const sut = new DeleteCustomFieldTemplateUseCase(templates);
  const notFound = { code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND };
  await expect(sut.execute("b", id)).rejects.toMatchObject(notFound);
  await sut.execute("a", id);
  await expect(sut.execute("a", id)).rejects.toMatchObject(notFound);
});

it("refuses one a record has, or had: it is archived instead", async () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const { id } = templates.seed();
  templates.inUse.add(id);
  await expect(
    new DeleteCustomFieldTemplateUseCase(templates).execute("a", id),
  ).rejects.toMatchObject({
    statusCode: 409,
    code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_IN_USE,
  });
});
