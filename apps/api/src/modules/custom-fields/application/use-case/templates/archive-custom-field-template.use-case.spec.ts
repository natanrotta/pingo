import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { ErrorCodes } from "@shared/error/error-codes";
import { ArchiveCustomFieldTemplateUseCase } from "./archive-custom-field-template.use-case";
import { GetCustomFieldTemplateUseCase } from "./get-custom-field-template.use-case";

describe("ArchiveCustomFieldTemplateUseCase", () => {
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const sut = new ArchiveCustomFieldTemplateUseCase(
    templates,
    new GetCustomFieldTemplateUseCase(templates),
  );

  it("takes a template out of use, no longer applied by itself, and back", async () => {
    const { id } = templates.seed({ appliesToContacts: true });
    await expect(sut.execute("a", id, true)).resolves.toMatchObject({
      isArchived: true,
      appliesToContacts: false,
    });
    await expect(sut.execute("a", id, false)).resolves.toMatchObject({
      isArchived: false,
    });
  });

  it("does not find another account's", async () => {
    const { id } = templates.seed();
    await expect(sut.execute("b", id, true)).rejects.toMatchObject({
      code: ErrorCodes.CUSTOM_FIELD_TEMPLATE_NOT_FOUND,
    });
  });
});
