import { FakeEmailWebhookEndpoint } from "@modules/email-marketing/test/fake-email-webhook-endpoint";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { GetEmailConnectionUseCase } from "./get-email-connection.use-case";

describe("GetEmailConnectionUseCase", () => {
  it("is the account's connection, masked, and null for an account without one", async () => {
    const connections = new InMemoryEmailConnectionsRepository();
    const seeded = connections.seed({
      accountId: "a",
      apiKey: "ms_secret_9f3a",
      webhookSecret: "whsec_c2VjcmV0",
    });
    const sut = new GetEmailConnectionUseCase(
      connections,
      new FakeEmailWebhookEndpoint(),
    );

    const mine = await sut.execute("a");
    expect(mine).toMatchObject({ apiKeyLast4: "9f3a", status: "ACTIVE" });
    expect(mine?.webhook.url).toBe(
      `https://api.pingo.test/api/webhooks/millionsend/${seeded.id}`,
    );
    expect(JSON.stringify(mine)).not.toContain("ms_secret");
    expect(JSON.stringify(mine)).not.toContain("whsec_");
    await expect(sut.execute("b")).resolves.toBeNull();
  });
});
