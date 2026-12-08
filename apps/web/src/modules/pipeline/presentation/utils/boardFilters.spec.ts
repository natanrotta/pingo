import { describe, expect, it } from "vitest";
import {
  assigneeFilterOf,
  dealFilterOf,
  isBoardFiltered,
  readBoardFilter,
} from "./boardFilters";

const AGENT = "3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5a6b";

describe("board filters", () => {
  it("reads the tags, status and order of the URL, and leaves out what it does not know", () => {
    expect(
      readBoardFilter(
        new URLSearchParams(
          "tag=t1&tag=t2&tag=t1&status=WON&sort=longestInStage",
        ),
      ),
    ).toEqual({
      tagIds: ["t1", "t2"],
      status: "WON",
      assignee: "all",
      sort: "longestInStage",
    });
    expect(
      readBoardFilter(new URLSearchParams("status=DONE&sort=newest")),
    ).toEqual({
      tagIds: [],
      status: "all",
      assignee: "all",
      sort: "manual",
    });
  });

  it("asks the API only for what filters", () => {
    expect(
      dealFilterOf("  ", { tagIds: [], status: "all", assignee: "all" }),
    ).toEqual({});
    const filter = dealFilterOf(" ana ", {
      tagIds: ["t1"],
      status: "LOST",
      assignee: "all",
    });
    expect(filter).toEqual({
      search: "ana",
      tagIds: ["t1"],
      statuses: ["LOST"],
    });
    expect(isBoardFiltered(filter)).toBe(true);
    expect(isBoardFiltered({})).toBe(false);
  });

  it("reads the assignee of the URL: the user, nobody or an agent's id", () => {
    const read = (query: string) =>
      readBoardFilter(new URLSearchParams(query)).assignee;
    expect(read("assignee=user")).toBe("user");
    expect(read("assignee=none")).toBe("none");
    expect(read(`assignee=${AGENT}`)).toBe(AGENT);
    expect(read("assignee=someone")).toBe("all");
  });

  it("asks the API for the deals of the user, of nobody or of one agent", () => {
    expect(assigneeFilterOf("all")).toBeUndefined();
    expect(assigneeFilterOf("user")).toBe("user");
    expect(assigneeFilterOf("none")).toBe("none");
    expect(assigneeFilterOf(AGENT)).toEqual({ agentId: AGENT });
    const filter = dealFilterOf("", {
      tagIds: [],
      status: "all",
      assignee: AGENT,
    });
    expect(filter).toEqual({ assignee: { agentId: AGENT } });
    expect(isBoardFiltered(filter)).toBe(true);
  });
});
