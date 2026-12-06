import { InMemoryEmailTemplatesRepository } from "@modules/email-marketing/test/in-memory-email-templates.repository";
import { CreateEmailTemplateUseCase } from "./create-email-template.use-case";

describe("CreateEmailTemplateUseCase", () => {
  it("saves the HTML sanitized, and no preheader as null", async () => {
    const templates = new InMemoryEmailTemplatesRepository();
    const created = await new CreateEmailTemplateUseCase(templates).execute({
      accountId: "a",
      name: "Convite",
      subject: "Oi {{nome}}",
      ctaUrl: "https://cuidda.digital",
      html: '<p onclick="x()">Oi</p><script>alert(1)</script><a href="{{cta_url}}">Ir</a>',
    });
    expect(created).toMatchObject({
      name: "Convite",
      preheader: null,
      html: '<p>Oi</p><a href="{{cta_url}}">Ir</a>',
    });
    expect(templates.rows.get(created.id)?.accountId).toBe("a");
  });
});
