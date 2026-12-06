import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { emailProviderRejected } from "@modules/email-marketing/application/service/email-errors";
import { FakeEmailWebhookEndpoint } from "@modules/email-marketing/test/fake-email-webhook-endpoint";
import { ErrorCodes } from "@shared/error/error-codes";
import { emailKeyInvalid } from "@modules/email-marketing/application/service/email-errors";
import { makeProviderAccount } from "@modules/email-marketing/test/email-marketing.factory";
import { FakeEmailCampaignProvider } from "@modules/email-marketing/test/fake-email-campaign-provider";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { FakeEmailSendQueue } from "@modules/email-marketing/test/fake-email-send-queue";
import { SaveEmailConnectionUseCase } from "./save-email-connection.use-case";

const KEY = "ms_live_secret_7c1d";
const input = {
  accountId: "a",
  apiKey: KEY,
  fromName: "Cuidda",
  fromEmail: "contato@Cuidda.digital",
};

describe("SaveEmailConnectionUseCase", () => {
  let connections: InMemoryEmailConnectionsRepository;
  let provider: FakeEmailCampaignProvider;
  let endpoint: FakeEmailWebhookEndpoint;
  let logger: ReturnType<typeof mockLoggerProvider>;
  let sendQueue: FakeEmailSendQueue;
  let sut: SaveEmailConnectionUseCase;

  beforeEach(() => {
    connections = new InMemoryEmailConnectionsRepository();
    provider = new FakeEmailCampaignProvider();
    endpoint = new FakeEmailWebhookEndpoint();
    logger = mockLoggerProvider();
    sendQueue = new FakeEmailSendQueue();
    sut = new SaveEmailConnectionUseCase(
      connections,
      provider,
      endpoint,
      logger,
      sendQueue,
    );
  });

  it("checks the key, then saves it ACTIVE with the domain and the plan's limit", async () => {
    provider.account = makeProviderAccount({ dailyLimit: 250 });
    const saved = await sut.execute({ ...input, replyTo: "oi@x.com" });

    expect(provider.checkedKeys).toEqual([KEY]);
    expect(saved).toMatchObject({
      apiKeyLast4: "7c1d",
      fromName: "Cuidda",
      fromEmail: "contato@Cuidda.digital",
      replyTo: "oi@x.com",
      domain: "cuidda.digital",
      dailyLimit: 250,
      planDailyLimit: 250,
      status: "ACTIVE",
    });
    expect(saved.domainVerifiedAt).not.toBeNull();
    expect(JSON.stringify(saved)).not.toContain(KEY);
    expect(connections.rows.get("a")).toMatchObject({
      apiKey: KEY,
      providerDomainId: "domain-1",
    });
  });

  it("falls back to 100 a day when the plan does not say", async () => {
    provider.account = makeProviderAccount({ dailyLimit: null });
    await expect(sut.execute(input)).resolves.toMatchObject({
      dailyLimit: 100,
    });
  });

  it("replaces the key of a connection the account already has", async () => {
    connections.seed({ accountId: "a", status: "INVALID", apiKey: "ms_old" });
    await sut.execute(input);
    expect(connections.rows.size).toBe(1);
    expect(connections.rows.get("a")).toMatchObject({
      apiKey: KEY,
      status: "ACTIVE",
    });
  });

  it("keeps the user's daily limit on a new key, lowered to a smaller plan", async () => {
    connections.seed({ accountId: "a", dailyLimit: 40, planDailyLimit: 100 });
    provider.account = makeProviderAccount({ dailyLimit: 500 });
    await expect(sut.execute(input)).resolves.toMatchObject({
      dailyLimit: 40,
      planDailyLimit: 500,
    });
    provider.account = makeProviderAccount({ dailyLimit: 30 });
    await expect(sut.execute(input)).resolves.toMatchObject({
      dailyLimit: 30,
      planDailyLimit: 30,
    });
  });

  it("saves nothing when MillionSend refuses the key", async () => {
    provider.failWith = emailKeyInvalid();
    await expect(sut.execute(input)).rejects.toMatchObject({
      statusCode: 422,
      code: ErrorCodes.EMAIL_PROVIDER_KEY_INVALID,
    });
    expect(connections.rows.size).toBe(0);
  });

  it("refuses a sender on a domain that only replies, saying which can send", async () => {
    await expect(
      sut.execute({ ...input, fromEmail: "a@acme.millionsend.email" }),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: ErrorCodes.EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED,
      details: { sendingDomains: ["cuidda.digital"] },
    });
    expect(connections.rows.size).toBe(0);
  });

  it("registers Pingo's webhook with its own secret and the events it uses", async () => {
    const saved = await sut.execute(input);

    const [id, webhook] = [...provider.webhooks.entries()][0]!;
    const row = connections.rows.get("a")!;
    expect(webhook).toMatchObject({
      apiKey: KEY,
      endpoint: `https://api.pingo.test/api/webhooks/millionsend/${row.id}`,
      events: expect.arrayContaining([
        "email.delivered",
        "email.clicked",
        "email.prefetched",
        "quota.reached",
        "deliverability.paused",
      ]),
    });
    expect(webhook!.signingSecret).toMatch(/^whsec_[A-Za-z0-9+/]{43}=$/);
    expect(row).toMatchObject({
      webhookId: id,
      webhookSecret: webhook!.signingSecret,
    });
    expect(saved.webhook).toMatchObject({
      url: webhook!.endpoint,
      registeredAt: expect.any(String),
      problem: null,
    });
    expect(JSON.stringify(saved)).not.toContain(webhook!.signingSecret);
  });

  it("replaces the previous webhook when the key is replaced", async () => {
    await sut.execute(input);
    const [first] = [...provider.webhooks.keys()];
    // The old key was revoked: the new one deletes it.
    provider.webhookFailures.set(KEY, emailKeyInvalid());
    const next = { ...input, apiKey: "ms_new_key_0001" };
    await sut.execute(next);

    expect(provider.webhooks.has(first!)).toBe(false);
    expect([...provider.webhooks.values()]).toEqual([
      expect.objectContaining({ apiKey: "ms_new_key_0001" }),
    ]);
  });

  it("keeps the previous webhook when the new key cannot register one", async () => {
    await sut.execute(input);
    const before = connections.rows.get("a")!;
    const next = { ...input, apiKey: "ms_new_key_0002" };
    provider.webhookFailures.set(next.apiKey, emailProviderRejected("x", 422));
    const saved = await sut.execute(next);

    expect(provider.webhooks.has(before.webhookId!)).toBe(true);
    expect(connections.rows.get("a")).toMatchObject({
      webhookId: before.webhookId,
      webhookSecret: before.webhookSecret,
      webhookError: "provider_rejected:x",
    });
    expect(saved.webhook.problem).toBe("provider_rejected");
  });

  it("still saves when the webhook cannot be registered, saying why", async () => {
    provider.webhookFailures.set(
      KEY,
      emailProviderRejected("invalid_endpoint", 422),
    );
    const saved = await sut.execute(input);
    expect(saved.status).toBe("ACTIVE");
    expect(saved.webhook).toMatchObject({
      registeredAt: null,
      problem: "provider_rejected",
      problemReason: "invalid_endpoint",
    });

    endpoint.usable = false;
    provider.webhookFailures.clear();
    const local = await sut.execute(input);
    expect(local.webhook).toMatchObject({
      url: null,
      registeredAt: null,
      problem: "public_url_unusable",
    });
    expect(provider.webhooks.size).toBe(0);
  });

  it("asks the queue for the account's sends: the pauses are cleared", async () => {
    await sut.execute(input);
    expect(sendQueue.sends).toEqual([{ accountId: "a" }]);
  });
});
