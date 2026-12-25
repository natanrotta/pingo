import { describe, expect, it } from "vitest";
import {
  displayValue,
  isBlank,
  isSameValue,
  isValidValue,
  phoneValueOf,
  typedPhoneOf,
} from "./fieldValue";

describe("fieldValue", () => {
  it("takes zero as an answer, and spaces or no option as none", () => {
    expect(isBlank(0)).toBe(false);
    expect([null, undefined, "", "  ", []].every(isBlank)).toBe(true);
  });

  it("compares options in any order, and blanks as equal", () => {
    expect(isSameValue(["a", "b"], ["b", "a"])).toBe(true);
    expect(isSameValue("", null)).toBe(true);
    expect(isSameValue(0, null)).toBe(false);
  });

  it("keeps a phone as E.164 and reads it back", () => {
    const value = phoneValueOf({ country: "BR", number: "(48) 99102-3381" });
    expect(value).toBe("+5548991023381");
    expect(typedPhoneOf(value)).toEqual({
      country: "BR",
      number: "(48) 99102-3381",
    });
    expect(phoneValueOf({ country: "PT", number: "" })).toBeNull();
  });

  it("checks dates and hours before saving typed input", () => {
    expect(isValidValue("DATE", "2026-02-29")).toBe(false);
    expect(isValidValue("DATE", "2028-02-29")).toBe(true);
    expect(isValidValue("DATE", "31/12")).toBe(false);
    expect(isValidValue("HOUR", "24:00")).toBe(false);
    expect(isValidValue("HOUR", "14:7")).toBe(false);
    expect(isValidValue("HOUR", "14:07")).toBe(true);
  });

  it("refuses half a phone", () => {
    expect(isValidValue("PHONE", "+554899")).toBe(false);
    expect(isValidValue("PHONE", "+5548991023381")).toBe(true);
    expect(isValidValue("PHONE", null)).toBe(true);
  });

  it("says an answer in words", () => {
    const options = [
      { id: "a", label: "Ouro", isArchived: true },
      { id: "b", label: "Prata", isArchived: false },
    ];
    expect(displayValue({ type: "MULTI_OPTION", options }, ["a", "b"])).toBe(
      "Ouro, Prata",
    );
    expect(displayValue({ type: "RICH_TEXT", options: [] }, "<p>oi</p>")).toBe(
      "oi",
    );
  });
});
