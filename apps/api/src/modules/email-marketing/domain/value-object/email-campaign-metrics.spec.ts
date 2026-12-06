import { emptyCampaignCounts } from "../entity/email-campaign.entity";
import {
  campaignMetrics,
  emptyCampaignTally,
  rateOf,
} from "./email-campaign-metrics";

describe("campaignMetrics", () => {
  it("has no rate before anything was sent", () => {
    const metrics = campaignMetrics(
      emptyCampaignCounts(),
      emptyCampaignTally(),
    );
    expect(metrics.rates).toEqual({
      delivered: null,
      opened: null,
      clicked: null,
      clickedOfOpened: null,
    });
    expect(metrics.lastActivityAt).toBeNull();
  });

  it("divides each step by the one it comes from", () => {
    const counts = {
      ...emptyCampaignCounts(),
      DELIVERED: 80,
      BOUNCED: 6,
      COMPLAINED: 2,
      FAILED: 1,
      SUPPRESSED: 1,
      SKIPPED: 10,
      total: 100,
    };
    const metrics = campaignMetrics(counts, {
      sent: 90,
      delivered: 82,
      opened: 41,
      clicked: 10,
      unsubscribed: 3,
      lastActivityAt: new Date("2026-12-01T10:00:00Z"),
    });
    expect(metrics).toMatchObject({
      audience: 100,
      sent: 90,
      delivered: 82,
      opened: 41,
      clicked: 10,
      bounced: 6,
      complained: 2,
      failed: 1,
      suppressed: 1,
      unsubscribed: 3,
      skipped: 10,
      lastActivityAt: "2026-12-01T10:00:00.000Z",
    });
    expect(metrics.rates.delivered).toBeCloseTo(82 / 90);
    expect(metrics.rates.opened).toBeCloseTo(0.5);
    expect(metrics.rates.clicked).toBeCloseTo(10 / 82);
    expect(metrics.rates.clickedOfOpened).toBeCloseTo(10 / 41);
  });

  it("rateOf is null over zero", () => {
    expect(rateOf(0, 0)).toBeNull();
    expect(rateOf(0, 4)).toBe(0);
  });
});
