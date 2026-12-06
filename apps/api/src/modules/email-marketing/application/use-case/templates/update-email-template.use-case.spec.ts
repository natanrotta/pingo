import { ErrorCodes } from "@shared/error/error-codes";
import { InMemoryEmailTemplatesRepository } from "@modules/email-marketing/test/in-memory-email-templates.repository";
import { UpdateEmailTemplateUseCase } from "./update-email-template.use-case";

describe("UpdateEmailTemplateUseCase", () => {
  const templates = new InMemoryEmailTemplatesRepository();
  const sut = new UpdateEmailTemplateUseCase(templates);
  const template = templates.seed({ accountId: "a", preheader: "Veja" });

  it("changes what it is given, sanitizing new HTML", async () => {
    await expect(
      sut.execute({
        accountId: "a",
        id: template.id,
        subject: "Novo",
        preheader: null,
        html: '<img src="x.png" onerror="x()">',
      }),
    ).resolves.toMatchObject({
      subject: "Novo",
      preheader: null,
      html: '<img src="x.png">',
      ctaUrl: "https://cuidda.digital",
    });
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
