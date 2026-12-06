import { FakeEmailWebhookEndpoint } from "@modules/email-marketing/test/fake-email-webhook-endpoint";
import { ErrorCodes } from "@shared/error/error-codes";
import { emailKeyInvalid } from "@modules/email-marketing/application/service/email-errors";
import { makeProviderAccount } from "@modules/email-marketing/test/email-marketing.factory";
import { FakeEmailCampaignProvider } from "@modules/email-marketing/test/fake-email-campaign-provider";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { FakeEmailSendQueue } from "@modules/email-marketing/test/fake-email-send-queue";
import { UpdateEmailSenderUseCase } from "./update-email-sender.use-case";

describe("UpdateEmailSenderUseCase", () => {
  let connections: InMemoryEmailConnectionsRepository;
  let provider: FakeEmailCampaignProvider;
  let sendQueue: FakeEmailSendQueue;
  let sut: UpdateEmailSenderUseCase;

  beforeEach(() => {
    connections = new InMemoryEmailConnectionsRepository();
    provider = new FakeEmailCampaignProvider();
    sendQueue = new FakeEmailSendQueue();
    sut = new UpdateEmailSenderUseCase(
      connections,
      provider,
      new FakeEmailWebhookEndpoint(),
      sendQueue,
    );
    connections.seed({ accountId: "a" });
  });

  it("changes the name, the reply-to and an address on the same domain without asking MillionSend", async () => {
    await expect(
      sut.execute({
        accountId: "a",
        fromName: "Ana",
        fromEmail: "ana@cuidda.digital",
        replyTo: "r@x.com",
      }),
    ).resolves.toMatchObject({
      fromName: "Ana",
      fromEmail: "ana@cuidda.digital",
      replyTo: "r@x.com",
    });
    expect(provider.checkedKeys).toEqual([]);
    await expect(
      sut.execute({ accountId: "a", replyTo: null }),
    ).resolves.toMatchObject({ replyTo: null, fromName: "Ana" });
  });

  it("checks a sender on another domain with the stored key", async () => {
    provider.account = makeProviderAccount({
      domains: [{ id: "d9", name: "novo.com", canSendCampaigns: true }],
    });
    await expect(
      sut.execute({ accountId: "a", fromEmail: "oi@novo.com" }),
    ).resolves.toMatchObject({ domain: "novo.com", fromEmail: "oi@novo.com" });
    expect(provider.checkedKeys).toEqual(["ms_stored_key_9f3a"]);
    expect(connections.rows.get("a")?.providerDomainId).toBe("d9");
  });

  it("refuses a domain that cannot send, and keeps the sender", async () => {
    await expect(
      sut.execute({ accountId: "a", fromEmail: "oi@outro.com" }),
    ).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED,
    });
    expect(connections.rows.get("a")?.fromEmail).toBe("contato@cuidda.digital");
  });

  it("marks the connection INVALID when the stored key is refused", async () => {
    provider.failWith = emailKeyInvalid();
    await expect(
      sut.execute({ accountId: "a", fromEmail: "oi@outro.com" }),
    ).rejects.toMatchObject({ code: ErrorCodes.EMAIL_PROVIDER_KEY_INVALID });
    expect(connections.rows.get("a")?.status).toBe("INVALID");
  });

  it("sets the daily limit from 1 to the plan's quota", async () => {
    connections.rows.get("a")!.planDailyLimit = 300;
    await expect(
      sut.execute({ accountId: "a", dailyLimit: 300 }),
    ).resolves.toMatchObject({ dailyLimit: 300, planDailyLimit: 300 });
    await expect(
      sut.execute({ accountId: "a", dailyLimit: 1 }),
    ).resolves.toMatchObject({ dailyLimit: 1 });
    expect(provider.checkedKeys).toEqual([]);
  });

  it.each([301, 10_000])(
    "refuses a daily limit of %i, above the plan's quota (422)",
    async (dailyLimit) => {
      connections.rows.get("a")!.planDailyLimit = 300;
      await expect(
        sut.execute({ accountId: "a", dailyLimit }),
      ).rejects.toMatchObject({
        statusCode: 422,
        code: ErrorCodes.EMAIL_DAILY_LIMIT_ABOVE_PLAN,
        details: { max: 300 },
      });
      expect(connections.rows.get("a")?.dailyLimit).toBe(100);
    },
  );

  it("is 409 without a connection", async () => {
    await expect(
      sut.execute({ accountId: "b", fromName: "X" }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.EMAIL_PROVIDER_NOT_CONNECTED,
    });
  });

  it("asks the queue for the sends only when the daily limit changed", async () => {
    await sut.execute({ accountId: "a", fromName: "Ana" });
    expect(sendQueue.sends).toEqual([]);
    await sut.execute({ accountId: "a", dailyLimit: 50 });
    expect(sendQueue.sends).toEqual([{ accountId: "a" }]);
  });
});
