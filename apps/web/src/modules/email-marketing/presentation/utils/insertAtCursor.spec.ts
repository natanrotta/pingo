import { describe, expect, it } from "vitest";
import { insertAtCursor, variableToken } from "./insertAtCursor";

describe("insertAtCursor", () => {
  it("writes at the cursor and puts the cursor after it", () => {
    expect(insertAtCursor("<p>Oi </p>", "{{nome}}", 6)).toEqual({
      value: "<p>Oi {{nome}}</p>",
      cursor: 14,
    });
  });

  it("replaces the selection", () => {
    expect(insertAtCursor("Oi NOME!", "{{nome}}", 3, 7)).toEqual({
      value: "Oi {{nome}}!",
      cursor: 11,
    });
  });

  it("goes to the end when the field never had a cursor, and clamps the rest", () => {
    expect(insertAtCursor("abc", "X", null)).toEqual({ value: "abcX", cursor: 4 });
    expect(insertAtCursor("abc", "X", 99, 120)).toEqual({ value: "abcX", cursor: 4 });
    expect(insertAtCursor("abc", "X", -5)).toEqual({ value: "Xabc", cursor: 1 });
  });

  it("spells a variable the way the renderer reads it", () => {
    expect(variableToken("primeiro_nome")).toBe("{{primeiro_nome}}");
  });
});
