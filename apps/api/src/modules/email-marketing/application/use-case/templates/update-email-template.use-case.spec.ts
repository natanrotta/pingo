import { ErrorCodes } from "@shared/error/error-codes";
import { InMemoryEmailTemplatesRepository } from "@modules/email-marketing/test/in-memory-email-templates.repository";
import { UpdateEmailTemplateUseCase } from "./update-email-template.use-case";

describe("UpdateEmailTemplateUseCase", () => {
  const templates = new InMemoryEmailTemplatesRepository();
  const sut = new UpdateEmailTemplateUseCase(templates);
  const template = templates.seed({ accountId: "a" });

  it("changes what it is given, sanitizing new HTML", async () => {
    await expect(
      sut.execute({
        accountId: "a",
        id: template.id,
        subject: "Novo",
        html: '<img src="x.png" onerror="x()">',
      }),
    ).resolves.toMatchObject({
      subject: "Novo",
      html: '<img src="x.png">',
    });
  });

  it("refuses a new text with a variable Pingo does not know, and only that", async () => {
    await expect(
      sut.execute({ accountId: "a", id: template.id, html: "{{nome}}" }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: ErrorCodes.EMAIL_TEMPLATE_VARIABLE_REFUSED,
      details: { field: "html", reason: "unknown", variables: ["nome"] },
    });
    // One saved before the variables may still be renamed.
    const old = templates.seed({ accountId: "a", subject: "Oi {{nome}}" });
    await expect(
      sut.execute({ accountId: "a", id: old.id, name: "Outro" }),
    ).resolves.toMatchObject({ name: "Outro", subject: "Oi {{nome}}" });
  });

  it("is 404 for another account's template", async () => {
    await expect(
      sut.execute({ accountId: "b", id: template.id, name: "x" }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.EMAIL_TEMPLATE_NOT_FOUND,
    });
  });
});
