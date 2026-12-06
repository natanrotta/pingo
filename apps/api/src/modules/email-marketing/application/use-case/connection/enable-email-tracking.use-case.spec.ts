import { ErrorCodes } from "@shared/error/error-codes";
import { FakeEmailCampaignProvider } from "@modules/email-marketing/test/fake-email-campaign-provider";
import { InMemoryEmailConnectionsRepository } from "@modules/email-marketing/test/in-memory-email-connections.repository";
import { EnableEmailTrackingUseCase } from "./enable-email-tracking.use-case";

describe("EnableEmailTrackingUseCase", () => {
  let connections: InMemoryEmailConnectionsRepository;
  let provider: FakeEmailCampaignProvider;
  let sut: EnableEmailTrackingUseCase;

  beforeEach(() => {
    connections = new InMemoryEmailConnectionsRepository();
    connections.seed({ accountId: "a", providerDomainId: "domain-7" });
    provider = new FakeEmailCampaignProvider();
    sut = new EnableEmailTrackingUseCase(connections, provider);
  });

  it("turns opens and clicks on through links.<domain> and shows the CNAME to add", async () => {
    const tracking = await sut.execute("a");
    expect(provider.trackingCalls).toEqual([
      { domainId: "domain-7" },
      { domainId: "domain-7", subdomain: "links" },
    ]);
    expect(tracking).toMatchObject({
      openTracking: true,
      clickTracking: true,
      subdomain: "links",
      record: {
        name: "links.cuidda.digital",
        type: "CNAME",
        status: "pending",
      },
      active: false,
    });
  });

  it("keeps a tracking host the domain already has", async () => {
    provider.tracking = { ...provider.tracking, subdomain: "t" };
    await sut.execute("a");
    expect(provider.trackingCalls.at(-1)).toEqual({
      domainId: "domain-7",
      subdomain: "t",
    });
  });

  it("is a 409 without a connection", async () => {
    await expect(sut.execute("b")).rejects.toMatchObject({
      code: ErrorCodes.EMAIL_PROVIDER_NOT_CONNECTED,
    });
  });
});
