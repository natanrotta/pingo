import { mockUserRepository } from "@test/mocks/repositories.mock";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { makeUser } from "@modules/user/test/user.factory";
import { ErrorCodes } from "@shared/error/error-codes";
import { emailKeyInvalid } from "@modules/email-marketing/application/service/email-errors";
import { FakeEmailCampaignProvider } from "@modules/email-marketing/test/fake-email-campaign-provider";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { InMemoryEmailTemplatesRepository } from "@modules/email-marketing/test/in-memory-email-templates.repository";
import { SendTestEmailTemplateUseCase } from "./send-test-email-template.use-case";

describe("SendTestEmailTemplateUseCase", () => {
  let templates: InMemoryEmailTemplatesRepository;
  let connections: InMemoryEmailConnectionsRepository;
  let provider: FakeEmailCampaignProvider;
  let users: ReturnType<typeof mockUserRepository>;
  let logger: ReturnType<typeof mockLoggerProvider>;
  let sut: SendTestEmailTemplateUseCase;
  const user = makeUser({
    id: "u-1",
    accountId: "a",
    name: "Ana Souza",
    email: "ana@x.com",
  });

  beforeEach(() => {
    templates = new InMemoryEmailTemplatesRepository();
    connections = new InMemoryEmailConnectionsRepository();
    provider = new FakeEmailCampaignProvider();
    users = mockUserRepository();
    users.findById.mockResolvedValue(user);
    logger = mockLoggerProvider();
    sut = new SendTestEmailTemplateUseCase(
      templates,
      connections,
      users,
      provider,
      logger,
    );
  });

  it("sends the template rendered for the signed-in user, to that user only", async () => {
    connections.seed({ accountId: "a", replyTo: "r@cuidda.digital" });
    const template = templates.seed({
      accountId: "a",
      subject: "Oi {{primeiro_nome}}",
      ctaUrl: "https://cuidda.digital/a",
      html: '<p>{{nome}}</p><a href="{{cta_url}}">Ir</a>',
    });

    await expect(
      sut.execute({ accountId: "a", userId: "u-1", templateId: template.id }),
    ).resolves.toEqual({ to: "ana@x.com" });

    expect(provider.sent).toHaveLength(1);
    const { apiKey, email } = provider.sent[0]!;
    expect(apiKey).toBe("ms_stored_key_9f3a");
    expect(email).toMatchObject({
      fromName: "Cuidda",
      fromEmail: "contato@cuidda.digital",
      to: "ana@x.com",
      replyTo: "r@cuidda.digital",
      subject: "[Teste] Oi Ana",
      tags: { pingo_kind: "test", pingo_template: template.id },
    });
    // The footer's link leads nowhere, and no unsubscribe header is sent.
    expect(email.html).toMatch(
      /^<p>Ana Souza<\/p><a href="https:\/\/cuidda\.digital\/a\?utm_source=pingo&amp;utm_medium=email&amp;utm_campaign=teste">Ir<\/a><div [^>]*>Não quer mais receber estes e-mails\? <a href="#"/,
    );
    expect(email.unsubscribeUrl).toBeUndefined();
    expect(email.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
    const logged = JSON.stringify(logger.info.mock.calls);
    expect(logged).not.toContain("ms_stored_key");
    expect(logged).not.toContain("ana@x.com");
  });

  it("is 409 without a connection", async () => {
    const template = templates.seed({ accountId: "a" });
    await expect(
      sut.execute({ accountId: "a", userId: "u-1", templateId: template.id }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.EMAIL_PROVIDER_NOT_CONNECTED,
    });
  });

  it("is 404 for another account's template", async () => {
    connections.seed({ accountId: "a" });
    const template = templates.seed({ accountId: "b" });
    await expect(
      sut.execute({ accountId: "a", userId: "u-1", templateId: template.id }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.EMAIL_TEMPLATE_NOT_FOUND,
    });
    expect(provider.sent).toEqual([]);
  });

  it("marks the connection INVALID when MillionSend refuses the key", async () => {
    connections.seed({ accountId: "a" });
    const template = templates.seed({ accountId: "a" });
    provider.failWith = emailKeyInvalid();
    await expect(
      sut.execute({ accountId: "a", userId: "u-1", templateId: template.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.EMAIL_PROVIDER_KEY_INVALID });
    expect(connections.rows.get("a")?.status).toBe("INVALID");
  });

  it("is a 503 that leaves the connection as it is when the stored key does not open here", async () => {
    connections.seed({ accountId: "a", apiKey: null });
    const template = templates.seed({ accountId: "a" });
    await expect(
      sut.execute({ accountId: "a", userId: "u-1", templateId: template.id }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCodes.EMAIL_CONNECTION_KEY_UNREADABLE,
    });
    expect(connections.rows.get("a")?.status).toBe("ACTIVE");
    expect(provider.sent).toEqual([]);
  });
});
