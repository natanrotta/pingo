import { describe, expect, it } from "vitest";
import { makeEmailMetrics as metricsOf } from "@/test/factories";
import { formatRate, problemsOf } from "./campaignMetrics";

describe("formatRate", () => {
  it("writes a percentage with one decimal, or a dash", () => {
    expect(formatRate(0.4215)).toBe("42,2%");
    expect(formatRate(1)).toBe("100%");
    expect(formatRate(null)).toBe("—");
  });
});

describe("problemsOf", () => {
  it("counts each problem and all of them as a share of what was sent", () => {
    const { items, share } = problemsOf(
      metricsOf({ sent: 160, bounced: 3, failed: 1, suppressed: 1, unsubscribed: 2, skipped: 4 }),
    );
    expect(items.map((p) => p.key)).toEqual([
      "bounced",
      "complained",
      "failed",
      "suppressed",
      "unsubscribed",
      "skipped",
    ]);
    expect(items[0]).toEqual({ key: "bounced", count: 3 });
    expect(share).toBeCloseTo(11 / 160);
    expect(problemsOf(metricsOf()).share).toBeNull();
  });
});
