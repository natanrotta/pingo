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
      createdAt: "2026-01-01T12:00:00.000Z",
      updatedAt: "2026-01-02T12:00:00.000Z",
    });
  });

  it("says a domain never checked as null", () => {
    expect(
      makeEmailConnection({ domainVerifiedAt: null }).toJSON().domainVerifiedAt,
    ).toBeNull();
  });
});
