import { ErrorCodes } from "@shared/error/error-codes";
import { emailKeyInvalid } from "@modules/email-marketing/application/service/email-errors";
import { FakeEmailCampaignProvider } from "@modules/email-marketing/test/fake-email-campaign-provider";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { GetEmailTrackingUseCase } from "./get-email-tracking.use-case";

describe("GetEmailTrackingUseCase", () => {
  it("reads the tracking of the sender's domain, active only once the CNAME resolves", async () => {
    const connections = new InMemoryEmailConnectionsRepository();
    connections.seed({ accountId: "a", providerDomainId: "domain-7" });
    const provider = new FakeEmailCampaignProvider();
    const sut = new GetEmailTrackingUseCase(connections, provider);
    const record = {
      name: "links.cuidda.digital",
      type: "CNAME",
      value: "track.millionsend-dns.com",
      status: "pending",
    };
    provider.tracking = {
      name: "cuidda.digital",
      openTracking: true,
      clickTracking: true,
      subdomain: "links",
      trackingRecord: record,
    };

    await expect(sut.execute("a")).resolves.toEqual({
      domain: "cuidda.digital",
      openTracking: true,
      clickTracking: true,
      subdomain: "links",
      record,
      active: false,
    });
    expect(provider.trackingCalls).toEqual([{ domainId: "domain-7" }]);

    provider.tracking.trackingRecord = { ...record, status: "verified" };
    await expect(sut.execute("a")).resolves.toMatchObject({ active: true });
  });

  it("marks the connection INVALID when MillionSend refuses the key", async () => {
    const connections = new InMemoryEmailConnectionsRepository();
    connections.seed({ accountId: "a" });
    const provider = new FakeEmailCampaignProvider();
    provider.failWith = emailKeyInvalid();
    await expect(
      new GetEmailTrackingUseCase(connections, provider).execute("a"),
    ).rejects.toMatchObject({ code: ErrorCodes.EMAIL_PROVIDER_KEY_INVALID });
    expect(connections.rows.get("a")?.status).toBe("INVALID");
  });
});
