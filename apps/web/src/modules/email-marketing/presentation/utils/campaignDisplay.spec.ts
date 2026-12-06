import { describe, expect, it } from "vitest";
import type { EmailCampaign } from "@/modules/email-marketing/domain/entities/EmailMarketing";
import {
  CAMPAIGN_TONES,
  campaignSubtitle,
  filterCampaigns,
  NO_CAMPAIGN_LIST_FILTER,
  sentCount,
  sentShare,
  type CampaignListFilter,
} from "./campaignDisplay";

const counts = (overrides: Partial<EmailCampaign["counts"]> = {}) => ({
  QUEUED: 0,
  SENDING: 0,
  SENT: 0,
  DELIVERED: 0,
  BOUNCED: 0,
  COMPLAINED: 0,
  FAILED: 0,
  SUPPRESSED: 0,
  SKIPPED: 0,
  total: 0,
  ...overrides,
});

describe("campaignDisplay", () => {
  it("counts what left as sent, skipped and failed apart", () => {
    const campaign = {
      counts: counts({ SENT: 3, DELIVERED: 2, FAILED: 1, QUEUED: 4, total: 10 }),
    };
    expect(sentCount(campaign)).toBe(5);
    expect(sentShare(campaign)).toBe(0.5);
    expect(sentShare({ counts: counts() })).toBe(0);
  });

  it("says when a scheduled campaign starts, in São Paulo", () => {
    expect(
      campaignSubtitle(
        { status: "SCHEDULED", scheduledAt: "2026-01-12T12:00:00.000Z", pausedReason: null },
        undefined,
      ),
    ).toEqual({ key: "campaigns.startsAt", values: { day: "12/01", time: "09:00" } });
  });

  it("says a sending one waits for the quota, back at 21:00", () => {
    const quota = { remaining: 0, resetsAt: "2026-01-13T00:00:00.000Z" };
    const sending = { status: "SENDING" as const, scheduledAt: null, pausedReason: null };
    expect(campaignSubtitle(sending, quota)).toEqual({
      key: "campaigns.waitingQuota",
      values: { time: "21:00" },
    });
    expect(campaignSubtitle(sending, { ...quota, remaining: 5 })).toBeNull();
  });

  it("says why one is paused", () => {
    expect(
      campaignSubtitle(
        { status: "PAUSED", scheduledAt: null, pausedReason: "disconnected" },
        undefined,
      ),
    ).toEqual({ key: "campaigns.pausedReason.disconnected" });
  });
});

describe("filterCampaigns", () => {
  const base = {
    templateId: "t1",
    status: "SENDING" as const,
    startedAt: "2026-12-02T12:00:00.000Z",
    scheduledAt: null,
  };
  const list = [
    { ...base, id: "a", name: "Convite clínicas" },
    { ...base, id: "b", name: "Newsletter", templateId: "t2", status: "COMPLETED" as const },
    { ...base, id: "c", name: "Rascunho", status: "DRAFT" as const, startedAt: null },
  ] as unknown as EmailCampaign[];
  const ids = (filter: Partial<CampaignListFilter>) =>
    filterCampaigns(list, { ...NO_CAMPAIGN_LIST_FILTER, ...filter }).map((c) => c.id);

  it("keeps every campaign without a filter", () => {
    expect(ids({})).toEqual(["a", "b", "c"]);
  });

  it("narrows by name, status and template", () => {
    expect(ids({ search: "  CONVITE " })).toEqual(["a"]);
    expect(ids({ status: "COMPLETED" })).toEqual(["b"]);
    expect(ids({ templateId: "t1" })).toEqual(["a", "c"]);
  });

  it("narrows by the day it went out, leaving out what never did", () => {
    expect(ids({ sentFrom: "2026-12-02T00:00:00.000Z" })).toEqual(["a", "b"]);
    expect(ids({ sentTo: "2026-12-01T23:59:59.999Z" })).toEqual([]);
  });
});

describe("CAMPAIGN_TONES", () => {
  it("gives every status but the two quiet ones a color of its own", () => {
    const { DRAFT, CANCELED, ...colored } = CAMPAIGN_TONES;
    expect(DRAFT).toBe("neutral");
    expect(CANCELED).toBe("error");
    // A scheduled campaign never reads as one already sending.
    expect(colored.SCHEDULED).toBe("scheduled");
    expect(new Set(Object.values(colored)).size).toBe(
      Object.keys(colored).length,
    );
  });
});
