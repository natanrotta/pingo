import { describe, expect, it } from "vitest";
import { dealFilterOf, isBoardFiltered, readBoardFilter } from "./boardFilters";

describe("board filters", () => {
  it("reads the tags, status and order of the URL, and leaves out what it does not know", () => {
    expect(
      readBoardFilter(new URLSearchParams("tag=t1&tag=t2&tag=t1&status=WON&sort=longestInStage")),
    ).toEqual({ tagIds: ["t1", "t2"], status: "WON", sort: "longestInStage" });
    expect(readBoardFilter(new URLSearchParams("status=DONE&sort=newest"))).toEqual({
      tagIds: [],
      status: "all",
      sort: "manual",
    });
  });

  it("asks the API only for what filters", () => {
    expect(dealFilterOf("  ", { tagIds: [], status: "all" })).toEqual({});
    const filter = dealFilterOf(" ana ", { tagIds: ["t1"], status: "LOST" });
    expect(filter).toEqual({ search: "ana", tagIds: ["t1"], statuses: ["LOST"] });
    expect(isBoardFiltered(filter)).toBe(true);
    expect(isBoardFiltered({})).toBe(false);
  });
});
