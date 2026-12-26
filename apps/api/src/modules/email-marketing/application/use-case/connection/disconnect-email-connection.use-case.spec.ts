import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { mockLoggerProvider } from "@test/mocks/providers.mock";
import { emailProviderUnavailable } from "@modules/email-marketing/application/service/email-errors";
import { FakeEmailCampaignProvider } from "@modules/email-marketing/test/fake-email-campaign-provider";
import { InMemoryEmailCampaignsRepository } from "@modules/email-marketing/test/in-memory-email-campaigns.repository";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { DisconnectEmailConnectionUseCase } from "./disconnect-email-connection.use-case";

const copy = {
  subject: "Oi",
  html: "<p>Oi</p>",
};

describe("DisconnectEmailConnectionUseCase", () => {
  it("erases only the account's connection, and twice is harmless", async () => {
    const connections = new InMemoryEmailConnectionsRepository();
    connections.seed({ accountId: "a" });
    connections.seed({ accountId: "b" });
    const sut = new DisconnectEmailConnectionUseCase(
      connections,
      new InMemoryEmailCampaignsRepository(),
      new FakeEmailCampaignProvider(),
      mockLoggerProvider(),
    );

    await sut.execute("a", userOrigin("u"));
    await sut.execute("a", userOrigin("u"));
    expect([...connections.rows.keys()]).toEqual(["b"]);
  });

  it("pauses the account's sending and scheduled campaigns first", async () => {
    const connections = new InMemoryEmailConnectionsRepository();
    connections.seed({ accountId: "a" });
    const campaigns = new InMemoryEmailCampaignsRepository();
    const base = {
      templateId: "t",
      copy,
      startedAt: null,
      recipients: [],
    };
    const sending = await campaigns.create("a", {
      ...base,
      name: "s",
      status: "SENDING",
      scheduledAt: null,
    });
    const scheduled = await campaigns.create("a", {
      ...base,
      name: "sc",
      status: "SCHEDULED",
      scheduledAt: new Date("2026-02-01T12:00:00Z"),
    });
    const draft = await campaigns.create("a", {
      ...base,
      name: "d",
      copy: null,
      status: "DRAFT",
      scheduledAt: null,
    });
    const other = await campaigns.create("b", {
      ...base,
      name: "o",
      status: "SENDING",
      scheduledAt: null,
    });

    await new DisconnectEmailConnectionUseCase(
      connections,
      campaigns,
      new FakeEmailCampaignProvider(),
      mockLoggerProvider(),
    ).execute("a", userOrigin("u"));

    const row = (id: string) => campaigns.campaigns.get(id);
    expect(row(sending.id)).toMatchObject({
      status: "PAUSED",
      pausedReason: "disconnected",
    });
    expect(row(scheduled.id)?.status).toBe("PAUSED");
    expect(row(draft.id)?.status).toBe("DRAFT");
    expect(row(other.id)?.status).toBe("SENDING");
  });

  it("deletes the webhook at MillionSend, and disconnects even when it cannot", async () => {
    const logger = mockLoggerProvider();
    const provider = new FakeEmailCampaignProvider();
    const connections = new InMemoryEmailConnectionsRepository();
    const { id } = await provider.createWebhook("ms_stored_key_9f3a", {
      endpoint: "https://x/y",
      events: ["email.sent"],
      signingSecret: "whsec_x",
    });
    connections.seed({ accountId: "a", webhookId: id });
    const sut = new DisconnectEmailConnectionUseCase(
      connections,
      new InMemoryEmailCampaignsRepository(),
      provider,
      logger,
    );
    await sut.execute("a", userOrigin("u"));
    expect(provider.webhooks.size).toBe(0);

    connections.seed({ accountId: "a", webhookId: "wh_gone" });
    provider.webhookFailures.set(
      "ms_stored_key_9f3a",
      emailProviderUnavailable(),
    );
    await sut.execute("a", userOrigin("u"));
    expect(connections.rows.has("a")).toBe(false);
    // Said by its id, never with the key.
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ accountId: "a", webhookId: "wh_gone" }),
      expect.any(String),
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain("ms_stored");
  });
});
