import { describe, expect, it } from "vitest";
import { makeEmailMetrics as metricsOf } from "@/test/factories";
import type { EmailAbComparisonRow } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  bestClickVariation,
  formatRate,
  isCampaignLive,
  problemsOf,
} from "./campaignMetrics";

const row = (
  label: "A" | "B" | "C",
  delivered: number,
  clicked: number | null,
): EmailAbComparisonRow => ({
  campaignId: `c-${label}`,
  name: label,
  label,
  status: "COMPLETED",
  metrics: metricsOf({
    delivered,
    rates: { delivered: 1, opened: null, clicked, clickedOfOpened: null },
  }),
});

describe("formatRate", () => {
  it("writes a percentage with one decimal, or a dash", () => {
    expect(formatRate(0.4215)).toBe("42,2%");
    expect(formatRate(1)).toBe("100%");
    expect(formatRate(null)).toBe("—");
  });
});

describe("problemsOf", () => {
  it("gives each problem as a share of what was sent", () => {
    const problems = problemsOf(
      metricsOf({ sent: 200, bounced: 4, complained: 1, unsubscribed: 2 }),
    );
    expect(problems.map((p) => p.key)).toEqual([
      "bounced",
      "complained",
      "failed",
      "suppressed",
      "unsubscribed",
    ]);
    expect(problems[0]).toEqual({ key: "bounced", count: 4, rate: 0.02 });
    expect(problemsOf(metricsOf())[0]?.rate).toBeNull();
  });
});

describe("bestClickVariation", () => {
  it("picks the best click rate once every variation has 100 delivered", () => {
    expect(bestClickVariation([row("A", 120, 0.05), row("B", 100, 0.08)])).toBe(
      "c-B",
    );
  });

  it("picks none below 100 delivered in any variation", () => {
    expect(bestClickVariation([row("A", 500, 0.05), row("B", 99, 0.3)])).toBeNull();
  });

  it("picks none for a tie or a single variation", () => {
    expect(bestClickVariation([row("A", 100, 0.1), row("B", 100, 0.1)])).toBeNull();
    expect(bestClickVariation([row("A", 500, 0.1)])).toBeNull();
  });
});

describe("isCampaignLive", () => {
  const now = new Date("2026-12-01T12:00:00Z").getTime();
  it("is live while sending, or within 10 minutes of the last event", () => {
    expect(isCampaignLive({ status: "SENDING", metrics: metricsOf() }, now)).toBe(true);
    expect(
      isCampaignLive(
        {
          status: "COMPLETED",
          metrics: metricsOf({ lastActivityAt: "2026-12-01T11:55:00Z" }),
        },
        now,
      ),
    ).toBe(true);
    expect(
      isCampaignLive(
        {
          status: "COMPLETED",
          metrics: metricsOf({ lastActivityAt: "2026-12-01T11:45:00Z" }),
        },
        now,
      ),
    ).toBe(false);
    expect(isCampaignLive({ status: "DRAFT", metrics: metricsOf() }, now)).toBe(false);
  });
});
