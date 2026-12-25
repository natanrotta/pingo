import { describe, expect, it } from "vitest";
import { formatNational, readTypedPhone } from "./phoneInput";

describe("formatNational", () => {
  it("masks a Brazilian number as it is typed", () => {
    expect(formatNational("48", "BR")).toBe("48");
    expect(formatNational("4899", "BR")).toBe("(48) 99");
    expect(formatNational("48991023381", "BR")).toBe("(48) 99102-3381");
    expect(formatNational("4833334444", "BR")).toBe("(48) 3333-4444");
  });

  it("drops the 55 of a pasted Brazilian number and stops at 11 digits", () => {
    expect(formatNational("5548991023381", "BR")).toBe("(48) 99102-3381");
    expect(formatNational("489910233819", "BR")).toBe("(48) 99102-3381");
  });

  it("keeps only the digits for any other country", () => {
    expect(formatNational("(212) 555-0123", "US")).toBe("2125550123");
    expect(formatNational("1".repeat(20), "PT")).toHaveLength(15);
  });
});

describe("readTypedPhone", () => {
  it("keeps the country chosen", () => {
    expect(readTypedPhone("48991023381", "BR")).toEqual({
      country: "BR",
      number: "(48) 99102-3381",
    });
  });

  it("switches to the country of a number typed with +", () => {
    expect(readTypedPhone("+1 212 555 0123", "BR")).toEqual({
      country: "US",
      number: "2125550123",
    });
    expect(readTypedPhone("+55 48 99102-3381", "US")).toEqual({
      country: "BR",
      number: "(48) 99102-3381",
    });
  });

  it("reads a + it cannot place in the country chosen", () => {
    expect(readTypedPhone("+", "BR")).toEqual({ country: "BR", number: "" });
  });
});
