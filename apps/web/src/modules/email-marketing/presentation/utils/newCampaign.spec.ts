import { describe, expect, it } from "vitest";
import {
  emptyCampaign,
  hasCampaignFilter,
  quickSchedules,
  selectedCount,
  stepErrors,
  submitAction,
  toAudience,
  toCreateRequest,
  type NewCampaignState,
} from "./newCampaign";

// Friday, 2026-12-04 12:00 in São Paulo.
const NOW = new Date("2026-12-04T15:00:00Z");

const filled = (patch: Partial<NewCampaignState> = {}): NewCampaignState => ({
  ...emptyCampaign({ date: "2026-12-05", time: "09:00" }),
  name: " Black Friday ",
  templateId: "t1",
  selection: { mode: "ids", ids: ["c1", "c2"] },
  ...patch,
});

describe("stepErrors", () => {
  it("asks for a name and a template on the first step", () => {
    expect(stepErrors(emptyCampaign({ date: "", time: "" }), "config", NOW)).toEqual({
      name: "nameRequired",
      template: "templateRequired",
    });
    expect(stepErrors(filled(), "config", NOW)).toEqual({});
  });

  it("checks the schedule only when the campaign is scheduled", () => {
    const past = { date: "2026-12-01", time: "09:00" };
    expect(stepErrors(filled({ schedule: past }), "config", NOW)).toEqual({});
    expect(
      stepErrors(filled({ when: "schedule", schedule: past }), "config", NOW),
    ).toEqual({ schedule: "schedule_too_soon" });
  });

  it("asks for at least one contact on the second step", () => {
    expect(
      stepErrors(filled({ selection: { mode: "ids", ids: [] } }), "contacts"),
    ).toEqual({ contacts: "contactsRequired" });
    expect(
      stepErrors(filled({ selection: { mode: "filter", total: 5000 } }), "contacts"),
    ).toEqual({});
  });
});

describe("toCreateRequest", () => {
  it("sends the ticked contacts and trims the name", () => {
    expect(toCreateRequest(filled(), "draft")).toEqual({
      name: "Black Friday",
      templateId: "t1",
      audience: { kind: "contacts", contactIds: ["c1", "c2"] },
      action: "draft",
    });
  });

  it("sends the filter of a select all, and the instant of a schedule", () => {
    const state = filled({
      when: "schedule",
      selection: { mode: "filter", total: 3000 },
      filter: {
        ...filled().filter,
        search: " ana ",
        tagIds: ["tag1"],
        tagMatch: "all",
      },
    });
    expect(submitAction(state)).toBe("schedule");
    expect(toCreateRequest(state, "schedule")).toEqual({
      name: "Black Friday",
      templateId: "t1",
      audience: { kind: "filter", search: "ana", tagIds: ["tag1"], tagMatch: "all" },
      action: "schedule",
      scheduledAt: "2026-12-05T12:00:00.000Z",
    });
    expect(toAudience(filled({ selection: { mode: "filter", total: 1 } }))).toEqual({
      kind: "filter",
    });
    expect(
      toAudience(
        filled({
          selection: { mode: "filter", total: 1 },
          filter: {
            ...filled().filter,
            campaigns: { participated: [], notParticipated: ["camp1"] },
          },
        }),
      ),
    ).toEqual({ kind: "filter", campaigns: { notParticipated: ["camp1"] } });
  });
});

describe("selection helpers", () => {
  it("counts what is selected and knows a campaign filter", () => {
    expect(selectedCount({ mode: "ids", ids: ["a"] })).toBe(1);
    expect(selectedCount({ mode: "filter", total: 42 })).toBe(42);
    expect(hasCampaignFilter(filled().filter)).toBe(false);
    expect(
      hasCampaignFilter({
        ...filled().filter,
        campaigns: { participated: [], notParticipated: ["x"] },
      }),
    ).toBe(true);
  });
});

describe("quickSchedules", () => {
  it("offers tomorrow at 09:00 and 14:00 and the next Monday at 09:00", () => {
    expect(quickSchedules(NOW)).toEqual([
      { key: "tomorrowMorning", value: { date: "2026-12-05", time: "09:00" } },
      { key: "tomorrowAfternoon", value: { date: "2026-12-05", time: "14:00" } },
      { key: "monday", value: { date: "2026-12-07", time: "09:00" } },
    ]);
  });

  it("leaves Monday out on a Sunday: it is tomorrow", () => {
    const sunday = new Date("2026-12-06T15:00:00Z");
    expect(quickSchedules(sunday).map((pick) => pick.key)).toEqual([
      "tomorrowMorning",
      "tomorrowAfternoon",
    ]);
  });

  it("on a Monday, offers the next one", () => {
    const monday = new Date("2026-12-07T15:00:00Z");
    expect(quickSchedules(monday)[2]?.value.date).toBe("2026-12-14");
  });
});
