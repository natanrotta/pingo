import { describe, expect, it } from "vitest";
import {
  contactFilterOf,
  isFiltered,
  readContactFilter,
  toListQuery,
} from "./contactFilters";

const params = (query: string) => new URLSearchParams(query);

describe("contactFilters", () => {
  it("reads every filter of the URL, tags unique and sorted", () => {
    expect(
      readContactFilter(
        params(
          "tag=b&tag=a&tag=b&match=all&email=without&from=2026-11-01&to=2026-11-15",
        ),
      ),
    ).toEqual({
      tagIds: ["a", "b"],
      tagMatch: "all",
      email: "without",
      fromDay: "2026-11-01",
      toDay: "2026-11-15",
      campaigns: { participated: [], notParticipated: [] },
    });
  });

  it("leaves out what is not valid", () => {
    expect(
      readContactFilter(params("match=some&email=maybe&from=2026-02-31&tag=")),
    ).toEqual({
      tagIds: [],
      tagMatch: "any",
      email: "any",
      fromDay: null,
      toDay: null,
      campaigns: { participated: [], notParticipated: [] },
    });
  });

  it("takes the days whole, in the browser's zone", () => {
    const filter = contactFilterOf(
      readContactFilter(params("from=2026-11-15&to=2026-11-01")),
      "  ana ",
    );
    expect(filter.search).toBe("ana");
    expect(filter.createdFrom).toBe(new Date(2026, 10, 1).toISOString());
    expect(filter.createdTo).toBe(
      new Date(new Date(2026, 10, 16).getTime() - 1).toISOString(),
    );
  });

  it("sends only what filters", () => {
    const none = contactFilterOf(readContactFilter(params("")), "");
    expect(toListQuery(none, null)).toEqual({});
    expect(isFiltered(none)).toBe(false);

    const some = contactFilterOf(
      readContactFilter(
        params("tag=a&tag=b&match=all&email=with&from=2026-11-01"),
      ),
      "(48) 99102",
    );
    expect(toListQuery(some, "next")).toEqual({
      search: "(48) 99102",
      tagIds: ["a", "b"],
      tagMatch: "all",
      email: "with",
      createdFrom: new Date(2026, 10, 1).toISOString(),
      cursor: "next",
    });
    expect(isFiltered(some)).toBe(true);
  });

  it("reads the campaigns a contact was and was not in, one side each", () => {
    const url = readContactFilter(
      params("camp=c2&camp=c1&nocamp=c1&nocamp=c3"),
    );
    expect(url.campaigns).toEqual({
      participated: ["c1", "c2"],
      notParticipated: ["c3"],
    });
    const filter = contactFilterOf(url, "");
    expect(isFiltered(filter)).toBe(true);
    expect(toListQuery(filter, null)).toEqual({
      campaigns: { participated: ["c1", "c2"], notParticipated: ["c3"] },
    });
  });
});
