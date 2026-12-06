import { ErrorCodes } from "@shared/error/error-codes";
import { emailKeyInvalid } from "@modules/email-marketing/application/service/email-errors";
import { makeProviderAccount } from "@modules/email-marketing/test/email-marketing.factory";
import { FakeEmailCampaignProvider } from "@modules/email-marketing/test/fake-email-campaign-provider";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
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
  let sut: SaveEmailConnectionUseCase;

  beforeEach(() => {
    connections = new InMemoryEmailConnectionsRepository();
    provider = new FakeEmailCampaignProvider();
    sut = new SaveEmailConnectionUseCase(connections, provider);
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
});
