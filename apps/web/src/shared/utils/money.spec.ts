import { describe, expect, it } from "vitest";
import { centsFromTyped, formatCents, formatCentsCompact } from "./money";

const plain = (text: string) => text.replace(/\s/g, " ");

describe("money", () => {
  it("reads what is typed as a cash register: digits come in from the right", () => {
    expect(centsFromTyped("1234", 1_000_000)).toBe(1234);
    expect(centsFromTyped("12,34", 1_000_000)).toBe(1234);
    expect(centsFromTyped("1.234,5", 1_000_000)).toBe(12345);
    expect(centsFromTyped("0,00", 1_000_000)).toBe(0);
    expect(centsFromTyped("", 1_000_000)).toBeNull();
    expect(centsFromTyped("abc", 1_000_000)).toBeNull();
  });

  it("never goes past the most allowed", () => {
    expect(centsFromTyped("99999999999", 1_000)).toBe(1_000);
  });

  it("shows cents as reais", () => {
    expect(plain(formatCents(123456))).toBe("R$ 1.234,56");
    expect(formatCents(123456, false)).toBe("1.234,56");
    expect(plain(formatCentsCompact(150000))).toBe("R$ 1.500");
    expect(plain(formatCentsCompact(250_000_000))).toBe("R$ 2,5 mi");
  });
});
