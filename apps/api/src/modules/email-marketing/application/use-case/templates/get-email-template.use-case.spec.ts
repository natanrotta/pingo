import { ErrorCodes } from "@shared/error/error-codes";
import { InMemoryEmailTemplatesRepository } from "@modules/email-marketing/test/in-memory-email-templates.repository";
import { GetEmailTemplateUseCase } from "./get-email-template.use-case";

describe("GetEmailTemplateUseCase", () => {
  it("reads the account's template, and 404 for another account's or a deleted one", async () => {
    const templates = new InMemoryEmailTemplatesRepository();
    const mine = templates.seed({ accountId: "a" });
    const gone = templates.seed({ accountId: "a" });
    await templates.softDelete("a", gone.id);
    const sut = new GetEmailTemplateUseCase(templates);

    await expect(sut.execute("a", mine.id)).resolves.toMatchObject({
      id: mine.id,
    });
    for (const [account, id] of [
      ["b", mine.id],
      ["a", gone.id],
    ] as const) {
      await expect(sut.execute(account, id)).rejects.toMatchObject({
        statusCode: 404,
        code: ErrorCodes.EMAIL_TEMPLATE_NOT_FOUND,
      });
    }
  });
});
