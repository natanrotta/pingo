import { describe, expect, it } from "vitest";
import { pageOf } from "./recipientsPage";

describe("pageOf", () => {
  it("says the range and the pages when the total is known", () => {
    expect(pageOf(22, 22, 0, 10, false)).toEqual({
      from: 1,
      to: 10,
      totalLabel: "22",
      pages: 3,
      hasNext: true,
    });
    expect(pageOf(22, 22, 2, 10, false)).toMatchObject({ from: 21, to: 22, hasNext: false });
  });

  it("goes on past what is loaded while the API has more", () => {
    expect(pageOf(50, 120, 4, 10, true)).toMatchObject({
      from: 41,
      to: 50,
      totalLabel: "120",
      pages: 12,
      hasNext: true,
    });
  });

  it("says the count is open when a filter leaves it unknown", () => {
    expect(pageOf(50, 50, 0, 10, true)).toMatchObject({ totalLabel: "50+", pages: null });
  });
});
