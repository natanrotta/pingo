import { makeEmailCampaign } from "@modules/email-marketing/test/email-marketing.factory";
import { emptyCampaignCounts } from "./email-campaign.entity";

describe("EmailCampaign", () => {
  it("serializes its copy without the html, and never the account", () => {
    const json = makeEmailCampaign().toJSON();
    expect(json).toMatchObject({
      id: "campaign-1",
      name: "Black Friday",
      templateName: "Convite",
      subject: "Oi {{primeiro_nome}}",
      ctaUrl: "https://cuidda.digital/agenda",
      status: "SENDING",
      startedAt: "2026-01-02T12:00:00.000Z",
      scheduledAt: null,
    });
    expect(json).not.toHaveProperty("accountId");
    expect(json).not.toHaveProperty("html");
  });

  it("says a draft has no copy yet", () => {
    const json = makeEmailCampaign({ copy: null, status: "DRAFT" }).toJSON();
    expect(json).toMatchObject({
      subject: null,
      preheader: null,
      ctaUrl: null,
    });
  });

  it("counts queued and in-flight recipients as remaining", () => {
    const counts = { ...emptyCampaignCounts(), QUEUED: 3, SENDING: 1, SENT: 5 };
    expect(makeEmailCampaign({ counts }).remaining).toBe(4);
  });

  it("starts every status at zero", () => {
    const counts = emptyCampaignCounts();
    expect(counts.total).toBe(0);
    expect(counts.QUEUED + counts.SENT + counts.SKIPPED).toBe(0);
  });
});
