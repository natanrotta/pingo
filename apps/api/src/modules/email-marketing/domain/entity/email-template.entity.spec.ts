import { makeEmailTemplate } from "@modules/email-marketing/test/email-marketing.factory";

describe("EmailTemplate", () => {
  it("serializes without its account", () => {
    expect(makeEmailTemplate({ campaignCount: 2 }).toJSON()).toEqual({
      id: "template-1",
      name: "Convite",
      subject: "Oi, tudo bem?",
      html: '<p>Oi</p><a href="https://cuidda.digital/agenda">Agendar</a>',
      campaignCount: 2,
      createdAt: "2026-01-01T12:00:00.000Z",
      updatedAt: "2026-01-02T12:00:00.000Z",
    });
  });
});
