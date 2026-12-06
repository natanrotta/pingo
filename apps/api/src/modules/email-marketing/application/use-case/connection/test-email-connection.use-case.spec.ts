import { ErrorCodes } from "@shared/error/error-codes";
import {
  emailKeyInvalid,
  emailProviderUnavailable,
} from "@modules/email-marketing/application/service/email-errors";
import { makeProviderAccount } from "@modules/email-marketing/test/email-marketing.factory";
import { FakeEmailCampaignProvider } from "@modules/email-marketing/test/fake-email-campaign-provider";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { FakeEmailSendQueue } from "@modules/email-marketing/test/fake-email-send-queue";
import { TestEmailConnectionUseCase } from "./test-email-connection.use-case";

describe("TestEmailConnectionUseCase", () => {
  let connections: InMemoryEmailConnectionsRepository;
  let provider: FakeEmailCampaignProvider;
  let sendQueue: FakeEmailSendQueue;
  let sut: TestEmailConnectionUseCase;

  beforeEach(() => {
    connections = new InMemoryEmailConnectionsRepository();
    provider = new FakeEmailCampaignProvider();
    sendQueue = new FakeEmailSendQueue();
    sut = new TestEmailConnectionUseCase(connections, provider, sendQueue);
  });

  it("answers the domain and today's quota, and makes an INVALID connection ACTIVE again", async () => {
    connections.seed({ accountId: "a", status: "INVALID", dailyLimit: 100 });
    provider.account = makeProviderAccount({ dailyLimit: 300, sentToday: 12 });

    await expect(sut.execute("a")).resolves.toEqual({
      ok: true,
      domain: "cuidda.digital",
      dailyLimit: 300,
      sentToday: 12,
      resetsAt: "2026-01-03T00:00:00.000Z",
    });
    expect(provider.checkedKeys).toEqual(["ms_stored_key_9f3a"]);
    // The plan's quota is stored; the user's limit stays (it is below).
    expect(connections.rows.get("a")).toMatchObject({
      status: "ACTIVE",
      dailyLimit: 100,
      planDailyLimit: 300,
      domainVerifiedAt: expect.any(Date),
    });
  });

  it("lowers the user's daily limit to a smaller plan", async () => {
    connections.seed({ accountId: "a", dailyLimit: 80, planDailyLimit: 100 });
    provider.account = makeProviderAccount({ dailyLimit: 50 });
    await sut.execute("a");
    expect(connections.rows.get("a")).toMatchObject({
      dailyLimit: 50,
      planDailyLimit: 50,
    });
  });

  it("marks the connection INVALID on a refused key", async () => {
    connections.seed({ accountId: "a" });
    provider.failWith = emailKeyInvalid();
    await expect(sut.execute("a")).rejects.toMatchObject({
      statusCode: 422,
      code: ErrorCodes.EMAIL_PROVIDER_KEY_INVALID,
    });
    expect(connections.rows.get("a")?.status).toBe("INVALID");
  });

  it("is a 503 of Pingo's own, and leaves the status, when the stored key does not open here", async () => {
    connections.seed({ accountId: "a", apiKey: null });
    await expect(sut.execute("a")).rejects.toMatchObject({
      statusCode: 503,
      code: ErrorCodes.EMAIL_CONNECTION_KEY_UNREADABLE,
    });
    expect(connections.rows.get("a")?.status).toBe("ACTIVE");
    expect(provider.checkedKeys).toEqual([]);
  });

  it("keeps the status when MillionSend does not answer", async () => {
    connections.seed({ accountId: "a" });
    provider.failWith = emailProviderUnavailable();
    await expect(sut.execute("a")).rejects.toMatchObject({ statusCode: 503 });
    expect(connections.rows.get("a")?.status).toBe("ACTIVE");
  });

  it("is 422 when the sender's domain stopped sending, and clears its verification", async () => {
    connections.seed({
      accountId: "a",
      fromEmail: "x@gone.com",
      status: "INVALID",
    });
    await expect(sut.execute("a")).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED,
      details: { sendingDomains: ["cuidda.digital"] },
    });
    expect(connections.rows.get("a")).toMatchObject({
      domainVerifiedAt: null,
      // The key itself was taken.
      status: "ACTIVE",
    });
  });

  it("is 409 without a connection", async () => {
    await expect(sut.execute("b")).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.EMAIL_PROVIDER_NOT_CONNECTED,
    });
  });

  it("asks the queue for the account's sends once the connection is ACTIVE", async () => {
    connections.seed({ accountId: "a", status: "INVALID" });
    await sut.execute("a");
    expect(sendQueue.sends).toEqual([{ accountId: "a" }]);
  });
});
