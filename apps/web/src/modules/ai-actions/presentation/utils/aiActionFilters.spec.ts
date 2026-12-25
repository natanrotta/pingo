import { describe, expect, it } from "vitest";
import {
  DEFAULT_AI_ACTION_FILTERS,
  hasActiveFilters,
  periodRange,
  toListFilter,
} from "./aiActionFilters";

const TODAY = "2026-12-08";
/** The browser's midnight of a day, as the API reads it. */
const midnight = (year: number, month: number, day: number) =>
  new Date(year, month - 1, day).toISOString();

describe("periodRange", () => {
  it("takes today whole: from its midnight to before the next one", () => {
    expect(periodRange("today", TODAY)).toEqual({
      from: midnight(2026, 12, 8),
      to: midnight(2026, 12, 9),
    });
  });

  it("reaches back 7 and 30 days, today included", () => {
    expect(periodRange("7d", TODAY)).toEqual({
      from: midnight(2026, 12, 2),
      to: midnight(2026, 12, 9),
    });
    expect(periodRange("30d", TODAY)).toEqual({
      from: midnight(2026, 11, 9),
      to: midnight(2026, 12, 9),
    });
  });

  it("crosses a month and a year", () => {
    expect(periodRange("7d", "2027-01-02")).toEqual({
      from: midnight(2026, 12, 27),
      to: midnight(2027, 1, 3),
    });
  });

  it("has no ends for everything", () => {
    expect(periodRange("all", TODAY)).toEqual({});
  });
});

describe("toListFilter", () => {
  it("asks Pendentes for nothing by default: no period, no status", () => {
    expect(toListFilter("pending", DEFAULT_AI_ACTION_FILTERS, TODAY)).toEqual(
      {},
    );
  });

  it("opens Histórico on today", () => {
    expect(toListFilter("history", DEFAULT_AI_ACTION_FILTERS, TODAY)).toEqual({
      from: midnight(2026, 12, 8),
      to: midnight(2026, 12, 9),
    });
  });

  it("sends the agent, the type, the search and, on Histórico, the status", () => {
    const filters = {
      search: "  odonto ",
      agentId: "a1",
      targetType: "deal",
      status: "refused",
      period: "all",
    } as const;

    expect(toListFilter("history", filters, TODAY)).toEqual({
      agentIds: ["a1"],
      targetTypes: ["deal"],
      search: "odonto",
      statuses: ["refused"],
    });
    // A request of yesterday stays in Pendentes whatever Histórico shows.
    expect(
      toListFilter("pending", { ...filters, period: "today" }, TODAY),
    ).toEqual({
      agentIds: ["a1"],
      targetTypes: ["deal"],
      search: "odonto",
    });
  });

  it("cuts a search at what the API takes", () => {
    const { search } = toListFilter("pending", {
      ...DEFAULT_AI_ACTION_FILTERS,
      search: "a".repeat(300),
    });
    expect(search).toHaveLength(200);
  });
});

describe("hasActiveFilters", () => {
  it("is off by default on both tabs", () => {
    expect(hasActiveFilters("pending", DEFAULT_AI_ACTION_FILTERS)).toBe(false);
    expect(hasActiveFilters("history", DEFAULT_AI_ACTION_FILTERS)).toBe(false);
  });

  it("counts the search, the agent and the type on both", () => {
    for (const patch of [
      { search: "x" },
      { agentId: "a1" },
      { targetType: "chat" as const },
    ]) {
      const filters = { ...DEFAULT_AI_ACTION_FILTERS, ...patch };
      expect(hasActiveFilters("pending", filters)).toBe(true);
      expect(hasActiveFilters("history", filters)).toBe(true);
    }
    expect(
      hasActiveFilters("pending", {
        ...DEFAULT_AI_ACTION_FILTERS,
        search: " ",
      }),
    ).toBe(false);
  });

  it("counts the status and a period other than today only on Histórico", () => {
    const filters = {
      ...DEFAULT_AI_ACTION_FILTERS,
      status: "failed" as const,
      period: "7d" as const,
    };
    expect(hasActiveFilters("history", filters)).toBe(true);
    expect(hasActiveFilters("pending", filters)).toBe(false);
  });
});
