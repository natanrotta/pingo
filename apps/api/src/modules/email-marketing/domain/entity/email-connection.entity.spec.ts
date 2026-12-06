import { makeEmailConnection } from "@modules/email-marketing/test/email-marketing.factory";

describe("EmailConnection", () => {
  it("serializes the sender and the last 4 of the key, never the account", () => {
    expect(makeEmailConnection().toJSON()).toEqual({
      apiKeyLast4: "3f9a",
      fromName: "Cuidda",
      fromEmail: "contato@cuidda.digital",
      replyTo: null,
      domain: "cuidda.digital",
      domainVerifiedAt: "2026-01-01T12:00:00.000Z",
      dailyLimit: 100,
      status: "ACTIVE",
      pausedReason: null,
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
    expect(connection.toJSON()).toMatchObject({
      status: "PAUSED",
      pausedReason: "account_paused",
    });
    expect(connection.toJSON()).not.toHaveProperty("quotaResetsAt");
    expect(connection.quotaResetsAt).toEqual(new Date("2026-01-03T00:00:00Z"));
  });

  it("says a domain never checked as null", () => {
    expect(
      makeEmailConnection({ domainVerifiedAt: null }).toJSON().domainVerifiedAt,
    ).toBeNull();
  });
});
