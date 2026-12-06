import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { ErrorCodes } from "@shared/error/error-codes";
import {
  emailKeyInvalid,
  emailProviderUnavailable,
} from "@modules/email-marketing/application/service/email-errors";
import { FakeEmailCampaignProvider } from "@modules/email-marketing/test/fake-email-campaign-provider";
import { FakeEmailWebhookEndpoint } from "@modules/email-marketing/test/fake-email-webhook-endpoint";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { RegisterEmailWebhookUseCase } from "./register-email-webhook.use-case";

const KEY = "ms_stored_key_9f3a";

describe("RegisterEmailWebhookUseCase", () => {
  let connections: InMemoryEmailConnectionsRepository;
  let provider: FakeEmailCampaignProvider;
  let endpoint: FakeEmailWebhookEndpoint;
  let logger: ReturnType<typeof mockLoggerProvider>;
  let sut: RegisterEmailWebhookUseCase;

  beforeEach(() => {
    connections = new InMemoryEmailConnectionsRepository();
    provider = new FakeEmailCampaignProvider();
    endpoint = new FakeEmailWebhookEndpoint();
    logger = mockLoggerProvider();
    sut = new RegisterEmailWebhookUseCase(
      connections,
      provider,
      endpoint,
      logger,
    );
  });

  it("replaces the webhook with a new one and a new secret", async () => {
    const { id: old } = await provider.createWebhook(KEY, {
      endpoint: "https://old",
      events: ["email.sent"],
      signingSecret: "whsec_b2xk",
    });
    connections.seed({
      accountId: "a",
      webhookId: old,
      webhookSecret: "whsec_b2xk",
      webhookError: null,
    });

    const dto = await sut.execute("a");

    expect(provider.webhooks.has(old)).toBe(false);
    const [id, webhook] = [...provider.webhooks.entries()][0]!;
    expect(connections.rows.get("a")).toMatchObject({
      webhookId: id,
      webhookSecret: webhook!.signingSecret,
    });
    expect(webhook!.signingSecret).not.toBe("whsec_b2xk");
    expect(dto.webhook).toMatchObject({
      problem: null,
      url: webhook!.endpoint,
    });
  });

  it("records and says why when the public URL is unusable", async () => {
    connections.seed({ accountId: "a" });
    endpoint.usable = false;
    await expect(sut.execute("a")).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.EMAIL_WEBHOOK_URL_UNUSABLE,
    });
    expect(connections.rows.get("a")?.webhookError).toBe("public_url_unusable");
  });

  it("records MillionSend's failure, and a refused key marks the connection INVALID", async () => {
    connections.seed({ accountId: "a" });
    provider.webhookFailures.set(KEY, emailProviderUnavailable());
    await expect(sut.execute("a")).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_PROVIDER_UNAVAILABLE,
    });
    expect(connections.rows.get("a")).toMatchObject({
      webhookError: "provider_unavailable",
      status: "ACTIVE",
    });

    provider.webhookFailures.set(KEY, emailKeyInvalid());
    await expect(sut.execute("a")).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_PROVIDER_KEY_INVALID,
    });
    expect(connections.rows.get("a")?.status).toBe("INVALID");
  });

  it("is a 409 without a connection", async () => {
    await expect(sut.execute("a")).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_PROVIDER_NOT_CONNECTED,
    });
  });

  describe("the new webhook comes first", () => {
    const seedOld = async () => {
      const { id } = await provider.createWebhook(KEY, {
        endpoint: "https://old",
        events: ["email.sent"],
        signingSecret: "whsec_b2xk",
      });
      connections.seed({
        accountId: "a",
        webhookId: id,
        webhookSecret: "whsec_b2xk",
        webhookError: null,
      });
      return id;
    };

    it("keeps the old webhook and its secret when the new one cannot be created", async () => {
      const old = await seedOld();
      provider.webhookFailures.set(KEY, emailProviderUnavailable());
      await expect(sut.execute("a")).rejects.toMatchObject({
        code: ErrorCodes.EMAIL_PROVIDER_UNAVAILABLE,
      });
      expect(provider.webhooks.has(old)).toBe(true);
      expect(connections.rows.get("a")).toMatchObject({
        webhookId: old,
        webhookSecret: "whsec_b2xk",
        webhookError: "provider_unavailable",
      });
      expect(logger.info).not.toHaveBeenCalled();
    });

    it("stores the new one even when the old one cannot be deleted, and logs its id only", async () => {
      const old = await seedOld();
      provider.deleteFailures.set(old, emailProviderUnavailable());
      const dto = await sut.execute("a");

      const row = connections.rows.get("a")!;
      expect(row.webhookId).not.toBe(old);
      expect(row.webhookError).toBeNull();
      expect(dto.webhook.problem).toBeNull();
      expect(logger.info).toHaveBeenCalledWith(
        {
          accountId: "a",
          webhookId: row.webhookId,
          action: "email_webhook_registered",
        },
        expect.any(String),
      );
      expect(logger.warn).toHaveBeenCalledWith(
        expect.objectContaining({ accountId: "a", webhookId: old }),
        expect.any(String),
      );
      const logged = JSON.stringify([
        logger.info.mock.calls,
        logger.warn.mock.calls,
      ]);
      expect(logged).not.toContain("whsec_");
      expect(logged).not.toContain(KEY);
    });

    it("deletes the new one when it cannot be stored, and keeps the old", async () => {
      const old = await seedOld();
      vi.spyOn(connections, "recordWebhook").mockRejectedValueOnce(
        new Error("db"),
      );
      await expect(sut.execute("a")).rejects.toThrow("db");
      expect([...provider.webhooks.keys()]).toEqual([old]);
      expect(connections.rows.get("a")?.webhookId).toBe(old);
    });
  });
});
