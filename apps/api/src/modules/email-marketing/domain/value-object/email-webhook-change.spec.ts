import { webhookChangeOf } from "./email-webhook-change";

const createdAt = new Date("2026-12-06T10:00:00.000Z");
const at = new Date("2026-12-06T10:00:05.000Z");

describe("webhookChangeOf", () => {
  it("dates delivery, opens and clicks by the event's own time", () => {
    expect(
      webhookChangeOf({ type: "email.delivered", createdAt, emailId: "e" }),
    ).toEqual({
      target: "recipient",
      emailId: "e",
      change: { kind: "delivered", at: createdAt },
    });
    expect(
      webhookChangeOf({
        type: "email.opened",
        createdAt,
        emailId: "e",
        openAt: at,
        openReason: "click",
      }),
    ).toMatchObject({ change: { kind: "opened", at, byClick: true } });
    expect(
      webhookChangeOf({
        type: "email.opened",
        createdAt,
        emailId: "e",
        openAt: null,
        openReason: null,
      }),
    ).toMatchObject({ change: { at: createdAt, byClick: false } });
    expect(
      webhookChangeOf({
        type: "email.clicked",
        createdAt,
        emailId: "e",
        clickAt: at,
        link: null,
      }),
    ).toMatchObject({ change: { kind: "clicked", at, link: null } });
  });

  it.each([
    ["https://loja.com/oferta?email=ana@x.com#top", "https://loja.com/oferta"],
    ["https://ana:segredo@loja.com:8443/a", "https://loja.com:8443/a"],
    // Signed for one person: it is none.
    ["https://api.pingo.com/api/email/unsubscribe/v1.r.sig", null],
    ["mailto:ana@x.com", null],
    ["x", null],
    [
      `https://loja.com/${"a".repeat(2000)}`,
      `https://loja.com/${"a".repeat(983)}`,
    ],
  ])("keeps which address was clicked, not who clicked: %s", (link, kept) => {
    expect(
      webhookChangeOf({
        type: "email.clicked",
        createdAt,
        emailId: "e",
        clickAt: at,
        link,
      }),
    ).toMatchObject({ change: { link: kept } });
  });

  it("retracts only a prefetched click", () => {
    expect(
      webhookChangeOf({
        type: "email.prefetched",
        createdAt,
        emailId: "e",
        clickAt: at,
      }),
    ).toMatchObject({ change: { kind: "click_retracted", clickAt: at } });
    expect(
      webhookChangeOf({
        type: "email.prefetched",
        createdAt,
        emailId: "e",
        clickAt: null,
      }),
    ).toEqual({ target: "none" });
  });

  it("suppresses a permanent bounce, a complaint and MillionSend's own list only", () => {
    const bounce = (bounceType: string | null) =>
      webhookChangeOf({
        type: "email.bounced",
        createdAt,
        emailId: "e",
        bounceType,
      });
    expect(bounce("Permanent")).toMatchObject({
      change: {
        status: "BOUNCED",
        error: "bounce_permanent",
        suppress: "bounced",
      },
    });
    expect(bounce("Transient")).toMatchObject({
      change: { error: "bounce_transient", suppress: null },
    });
    expect(bounce(null)).toMatchObject({
      change: { error: "bounce_undetermined", suppress: null },
    });
    expect(
      webhookChangeOf({ type: "email.complained", createdAt, emailId: "e" }),
    ).toMatchObject({
      change: { status: "COMPLAINED", suppress: "complained" },
    });
    const suppressed = (reason: string) =>
      webhookChangeOf({
        type: "email.suppressed",
        createdAt,
        emailId: "e",
        reason,
      });
    expect(suppressed("recipient_suppressed")).toMatchObject({
      change: {
        status: "SUPPRESSED",
        error: "recipient_suppressed",
        suppress: "suppressed",
      },
    });
    expect(suppressed("contact_unsubscribed")).toMatchObject({
      change: { suppress: null },
    });
    expect(
      webhookChangeOf({
        type: "email.failed",
        createdAt,
        emailId: "e",
        reason: null,
      }),
    ).toMatchObject({ change: { status: "FAILED", error: "provider_error" } });
  });

  it("turns the team's events into the connection's", () => {
    const resetsAt = new Date("2026-12-07T00:00:00Z");
    expect(
      webhookChangeOf({ type: "quota.paused", createdAt, resetsAt }),
    ).toEqual({ target: "account", change: { kind: "quota", resetsAt } });
    expect(
      webhookChangeOf({ type: "quota.reached", createdAt, resetsAt: null }),
    ).toEqual({ target: "none" });
    expect(
      webhookChangeOf({
        type: "deliverability.paused",
        createdAt,
        metric: "complaint_rate",
        rate: 0.003,
        limit: 0.001,
      }),
    ).toEqual({
      target: "account",
      change: {
        kind: "deliverability",
        at: createdAt,
        alert: {
          kind: "paused",
          metric: "complaint_rate",
          rate: 0.003,
          limit: 0.001,
        },
      },
    });
  });
});
