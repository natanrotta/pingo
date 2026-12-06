import { InMemoryEmailCampaignsRepository } from "@modules/email-marketing/test/in-memory-email-campaigns.repository";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { DisconnectEmailConnectionUseCase } from "./disconnect-email-connection.use-case";

const copy = {
  subject: "Oi",
  preheader: null,
  ctaUrl: "https://x.com",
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
    );

    await sut.execute("a");
    await sut.execute("a");
    expect([...connections.rows.keys()]).toEqual(["b"]);
  });

  it("pauses the account's sending and scheduled campaigns first", async () => {
    const connections = new InMemoryEmailConnectionsRepository();
    connections.seed({ accountId: "a" });
    const campaigns = new InMemoryEmailCampaignsRepository();
    const base = {
      templateId: "t",
      abTest: null,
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

    await new DisconnectEmailConnectionUseCase(connections, campaigns).execute(
      "a",
    );

    const row = (id: string) => campaigns.campaigns.get(id);
    expect(row(sending.id)).toMatchObject({
      status: "PAUSED",
      pausedReason: "disconnected",
    });
    expect(row(scheduled.id)?.status).toBe("PAUSED");
    expect(row(draft.id)?.status).toBe("DRAFT");
    expect(row(other.id)?.status).toBe("SENDING");
  });
});
