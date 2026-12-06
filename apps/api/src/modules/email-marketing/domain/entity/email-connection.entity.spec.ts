import { makeEmailConnection } from "@modules/email-marketing/test/email-marketing.factory";

const URL = "https://api.pingo.app/api/webhooks/millionsend/connection-1";

describe("EmailConnection", () => {
  it("serializes the sender and the last 4 of the key, never the account", () => {
    expect(makeEmailConnection().toDTO(URL)).toEqual({
      apiKeyLast4: "3f9a",
      fromName: "Cuidda",
      fromEmail: "contato@cuidda.digital",
      replyTo: null,
      domain: "cuidda.digital",
      domainVerifiedAt: "2026-01-01T12:00:00.000Z",
      dailyLimit: 100,
      planDailyLimit: 100,
      status: "ACTIVE",
      pausedReason: null,
      webhook: {
        url: URL,
        registeredAt: "2026-01-01T12:00:00.000Z",
        lastEventAt: null,
        problem: null,
        problemReason: null,
      },
      deliverabilityAlert: null,
      createdAt: "2026-01-01T12:00:00.000Z",
      updatedAt: "2026-01-02T12:00:00.000Z",
    });
  });

  it("says why MillionSend paused it, and keeps the quota pause to itself", () => {
    const connection = makeEmailConnection({
      status: "PAUSED",
      pausedReason: "account_paused",
      quotaResetsAt: new Date("2026-01-03T00:00:00Z"),
    });
    expect(connection.toDTO(URL)).toMatchObject({
      status: "PAUSED",
      pausedReason: "account_paused",
    });
    expect(connection.toDTO(URL)).not.toHaveProperty("quotaResetsAt");
    expect(connection.quotaResetsAt).toEqual(new Date("2026-01-03T00:00:00Z"));
  });

  it("says a domain never checked as null", () => {
    expect(
      makeEmailConnection({ domainVerifiedAt: null }).toDTO(URL)
        .domainVerifiedAt,
    ).toBeNull();
  });

  it("says why the webhook is not registered, with MillionSend's name", () => {
    const webhook = makeEmailConnection({
      webhookId: null,
      webhookError: "provider_rejected:invalid_endpoint",
    }).toDTO(null).webhook;
    expect(webhook).toEqual({
      url: null,
      registeredAt: null,
      lastEventAt: null,
      problem: "provider_rejected",
      problemReason: "invalid_endpoint",
    });
    expect(
      makeEmailConnection({ webhookId: null, webhookError: "nonsense" }).toDTO(
        null,
      ).webhook.problem,
    ).toBeNull();
  });

  it("says the last event and the deliverability alert with its date", () => {
    const dto = makeEmailConnection({
      lastEventAt: new Date("2026-01-05T10:00:00Z"),
      deliverabilityAlert: {
        kind: "warning",
        metric: "bounce_rate",
        rate: 0.05,
        limit: 0.04,
      },
      deliverabilityAlertAt: new Date("2026-01-05T09:00:00Z"),
    }).toDTO(URL);
    expect(dto.webhook.lastEventAt).toBe("2026-01-05T10:00:00.000Z");
    expect(dto.deliverabilityAlert).toEqual({
      kind: "warning",
      metric: "bounce_rate",
      rate: 0.05,
      limit: 0.04,
      at: "2026-01-05T09:00:00.000Z",
    });
  });
});
