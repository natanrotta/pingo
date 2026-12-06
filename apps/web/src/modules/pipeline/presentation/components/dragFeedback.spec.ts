import { describe, expect, it } from "vitest";
import { slotIndexAt } from "./dragFeedback";

describe("slotIndexAt", () => {
  const middles = [100, 200, 300];

  it("goes on top above the first card's middle", () => {
    expect(slotIndexAt(middles, 40)).toBe(0);
  });

  it("goes between two cards past the middle of the one above", () => {
    expect(slotIndexAt(middles, 150)).toBe(1);
    expect(slotIndexAt(middles, 250)).toBe(2);
  });

  it("goes at the bottom past the last card's middle", () => {
    expect(slotIndexAt(middles, 340)).toBe(3);
  });

  it("goes first in an empty column", () => {
    expect(slotIndexAt([], 10)).toBe(0);
  });
});
