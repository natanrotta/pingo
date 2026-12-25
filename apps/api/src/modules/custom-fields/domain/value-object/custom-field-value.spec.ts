import type { CustomFieldType, CustomFieldValue } from "@pingo/shared-types";
import { fitCustomFieldValue } from "./custom-field-value";

const options = [
  { id: "a", label: "A", isArchived: false },
  { id: "b", label: "B", isArchived: false },
  { id: "old", label: "Old", isArchived: true },
];
const fit = (
  type: CustomFieldType,
  value: unknown,
  current?: CustomFieldValue,
) => fitCustomFieldValue({ type, options }, value, current);

describe("fitCustomFieldValue", () => {
  it.each<[CustomFieldType, unknown, CustomFieldValue]>([
    ["TEXT", " oi ", "oi"],
    ["RICH_TEXT", "<p>oi</p>", "<p>oi</p>"],
    ["NUMBER", -1.5, -1.5],
    ["NUMBER", 0, 0],
    ["MONETARY", 1990, 1990],
    ["PHONE", "+5548991023381", "+5548991023381"],
    ["OPTION", "a", "a"],
    ["MULTI_OPTION", ["b", "a", "b"], ["a", "b"]],
    ["DATE", "2028-02-29", "2028-02-29"],
    ["HOUR", "23:59", "23:59"],
  ])("%s takes %j", (type, value, stored) => {
    expect(fit(type, value)).toEqual(stored);
  });

  it.each<[CustomFieldType, unknown]>([
    ["TEXT", null],
    ["TEXT", "  "],
    ["RICH_TEXT", "<p>&nbsp;</p>"],
    ["NUMBER", ""],
    ["MULTI_OPTION", []],
    ["DATE", undefined],
  ])("%s reads %j as blank", (type, value) => {
    expect(fit(type, value)).toBeNull();
  });

  it.each<[CustomFieldType, unknown]>([
    ["TEXT", 3],
    ["TEXT", "x".repeat(5001)],
    ["NUMBER", "3"],
    ["NUMBER", 1e16],
    ["MONETARY", 10.5],
    ["MONETARY", -1],
    ["PHONE", "48991023381"],
    ["OPTION", "nope"],
    ["OPTION", "old"],
    ["OPTION", ["a"]],
    ["MULTI_OPTION", "a"],
    ["MULTI_OPTION", ["a", "old"]],
    ["DATE", "2027-02-29"],
    ["DATE", "24/12/2026"],
    ["HOUR", "24:00"],
  ])("%s refuses %j", (type, value) => {
    expect(fit(type, value)).toBeUndefined();
  });

  it("keeps an archived option only where it is already the answer", () => {
    expect(fit("OPTION", "old", "old")).toBe("old");
    expect(fit("MULTI_OPTION", ["a", "old"], ["old"])).toEqual(["a", "old"]);
  });
});
