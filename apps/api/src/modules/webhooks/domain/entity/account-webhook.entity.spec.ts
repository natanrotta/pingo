import { makeAccountWebhook } from "@modules/webhooks/test/account-webhook.factory";

describe("AccountWebhook", () => {
  it("chose its events, of every pipeline when it names none", () => {
    const webhook = makeAccountWebhook({ eventTypes: ["deal.won"] });
    expect(webhook.chose("deal.won", "p1")).toBe(true);
    expect(webhook.chose("deal.lost", "p1")).toBe(false);
  });

  it("chose the pipelines of the deals only", () => {
    const webhook = makeAccountWebhook({
      eventTypes: ["deal.won", "contact.created", "chat.started"],
      pipelineIds: ["p1"],
    });
    expect(webhook.chose("deal.won", "p1")).toBe(true);
    expect(webhook.chose("deal.won", "p2")).toBe(false);
    expect(webhook.chose("contact.created", null)).toBe(true);
    expect(webhook.chose("chat.started", "p2")).toBe(true);
  });

  it("listens from its start on", () => {
    const listensSince = new Date("2026-12-25T10:00:00Z");
    const webhook = makeAccountWebhook({ listensSince });
    expect(webhook.listenedAt(listensSince)).toBe(true);
    expect(webhook.listenedAt(new Date("2026-12-25T09:59:59Z"))).toBe(false);
  });

  it("is shown without its secret", () => {
    const at = new Date("2026-12-25T10:00:00Z");
    const dto = makeAccountWebhook({
      paused: { at, reason: "gone" },
      failed: 2,
    }).toJSON();
    expect(dto).toMatchObject({
      paused: { at: at.toISOString(), reason: "gone" },
      failed: 2,
    });
    expect(JSON.stringify(dto)).not.toContain("sealed");
  });
});
