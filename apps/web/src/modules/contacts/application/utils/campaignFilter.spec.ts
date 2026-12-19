import { describe, expect, it } from "vitest";
import { toggleCampaign } from "./campaignFilter";

describe("toggleCampaign", () => {
  it("puts a campaign on one side, moves it across, and takes it out", () => {
    const empty = { participated: [], notParticipated: [] };
    const inIt = toggleCampaign(empty, "participated", "c1");
    expect(inIt).toEqual({ participated: ["c1"], notParticipated: [] });
    const moved = toggleCampaign(inIt, "notParticipated", "c1");
    expect(moved).toEqual({ participated: [], notParticipated: ["c1"] });
    expect(toggleCampaign(moved, "notParticipated", "c1")).toEqual(empty);
  });
});
