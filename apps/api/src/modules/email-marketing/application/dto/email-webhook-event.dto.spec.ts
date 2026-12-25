import { parseEmailWebhookPayload } from "./email-webhook-event.dto";

const base = { created_at: "2026-12-06T10:00:00.000Z" };
const email = { email_id: "em_1", from: "A <a@b.com>", to: ["c@d.com"] };

describe("parseEmailWebhookPayload", () => {
  it("reads the e-mail events Pingo uses", () => {
    expect(
      parseEmailWebhookPayload({
        ...base,
        type: "email.delivered",
        data: email,
      }),
    ).toEqual({
      type: "email.delivered",
      createdAt: new Date(base.created_at),
      emailId: "em_1",
    });
    expect(
      parseEmailWebhookPayload({
        ...base,
        type: "email.opened",
        data: {
          ...email,
          open: { timestamp: "2026-12-06T10:00:01.000Z", reason: "click" },
        },
      }),
    ).toMatchObject({
      openAt: new Date("2026-12-06T10:00:01.000Z"),
      openReason: "click",
    });
    expect(
      parseEmailWebhookPayload({
        ...base,
        type: "email.prefetched",
        data: { ...email, click: { timestamp: 1765015201000, link: "x" } },
      }),
    ).toMatchObject({ clickAt: new Date(1765015201000) });
    const clicked = (click: object | undefined) =>
      parseEmailWebhookPayload({
        ...base,
        type: "email.clicked",
        data: { ...email, click },
      });
    expect(
      clicked({ timestamp: 1765015201000, link: "https://loja.com/a" }),
    ).toMatchObject({
      clickAt: new Date(1765015201000),
      link: "https://loja.com/a",
    });
    // An odd link, or none, is still a click.
    expect(clicked({ timestamp: 1765015201000, link: 7 })).toMatchObject({
      clickAt: new Date(1765015201000),
      link: null,
    });
    expect(clicked(undefined)).toMatchObject({ clickAt: null, link: null });
    expect(
      parseEmailWebhookPayload({
        ...base,
        type: "email.bounced",
        data: { ...email, bounce: { type: "Permanent", message: "x" } },
      }),
    ).toMatchObject({ bounceType: "Permanent" });
    expect(
      parseEmailWebhookPayload({
        ...base,
        type: "email.suppressed",
        data: { ...email, suppressed: { reason: "recipient_suppressed" } },
      }),
    ).toMatchObject({ reason: "recipient_suppressed" });
  });

  it("reads the account events", () => {
    expect(
      parseEmailWebhookPayload({
        ...base,
        type: "quota.reached",
        data: {
          used: 100,
          limit: 100,
          period: "day",
          resets_at: "2026-12-07T00:00:00Z",
        },
      }),
    ).toEqual({
      type: "quota.reached",
      createdAt: new Date(base.created_at),
      resetsAt: new Date("2026-12-07T00:00:00Z"),
    });
    expect(
      parseEmailWebhookPayload({
        ...base,
        type: "deliverability.warning",
        data: {
          metric: "bounce_rate",
          rate: 0.05,
          limit: 0.04,
          window_days: 7,
        },
      }),
    ).toMatchObject({ metric: "bounce_rate", rate: 0.05, limit: 0.04 });
  });

  it("says other for an event Pingo does not subscribe to, null for a body that is none", () => {
    expect(
      parseEmailWebhookPayload({ ...base, type: "contact.created", data: {} }),
    ).toEqual({ type: "other" });
    expect(parseEmailWebhookPayload(null)).toBeNull();
    expect(
      parseEmailWebhookPayload({ type: "email.sent", data: email }),
    ).toBeNull();
    expect(
      parseEmailWebhookPayload({ ...base, type: "email.sent", data: {} }),
    ).toBeNull();
    expect(
      parseEmailWebhookPayload({
        ...base,
        type: "email.failed",
        data: { ...email, failed: { reason: "<script>" } },
      }),
    ).toBeNull();
  });
});
