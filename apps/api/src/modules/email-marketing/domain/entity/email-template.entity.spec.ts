import { makeEmailTemplate } from "@modules/email-marketing/test/email-marketing.factory";

describe("EmailTemplate", () => {
  it("serializes without its account", () => {
    expect(makeEmailTemplate({ preheader: "Veja" }).toJSON()).toEqual({
      id: "template-1",
      name: "Convite",
      subject: "Oi {{primeiro_nome}}",
      preheader: "Veja",
      ctaUrl: "https://cuidda.digital/agenda",
      html: '<p>Oi {{nome}}</p><a href="{{cta_url}}">Agendar</a>',
      createdAt: "2026-01-01T12:00:00.000Z",
      updatedAt: "2026-01-02T12:00:00.000Z",
    });
  });
});
