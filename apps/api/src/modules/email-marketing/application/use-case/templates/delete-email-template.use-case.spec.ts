import { ErrorCodes } from "@shared/error/error-codes";
import { InMemoryEmailTemplatesRepository } from "@modules/email-marketing/test/in-memory-email-templates.repository";
import { DeleteEmailTemplateUseCase } from "./delete-email-template.use-case";

describe("DeleteEmailTemplateUseCase", () => {
  it("soft-deletes the account's template; another account's and a second delete are 404", async () => {
    const templates = new InMemoryEmailTemplatesRepository();
    const template = templates.seed({ accountId: "a" });
    const sut = new DeleteEmailTemplateUseCase(templates);

    await expect(sut.execute("b", template.id)).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.EMAIL_TEMPLATE_NOT_FOUND,
    });
    await sut.execute("a", template.id);
    expect(templates.rows.get(template.id)?.deletedAt).toBeInstanceOf(Date);
    await expect(sut.execute("a", template.id)).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});
