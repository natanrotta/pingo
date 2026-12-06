import { InMemoryEmailTemplatesRepository } from "@modules/email-marketing/test/in-memory-email-templates.repository";
import { CreateEmailTemplateUseCase } from "./create-email-template.use-case";

describe("CreateEmailTemplateUseCase", () => {
  it("saves the HTML sanitized, and {{x}} text as it is", async () => {
    const templates = new InMemoryEmailTemplatesRepository();
    const created = await new CreateEmailTemplateUseCase(templates).execute({
      accountId: "a",
      name: "Convite",
      subject: "Oi {{nome}}",
      html: '<p onclick="x()">Oi</p><script>alert(1)</script><a href="https://x.com">{{nome}}</a>',
    });
    expect(created).toMatchObject({
      name: "Convite",
      subject: "Oi {{nome}}",
      html: '<p>Oi</p><a href="https://x.com">{{nome}}</a>',
    });
    expect(templates.rows.get(created.id)?.accountId).toBe("a");
  });
});
