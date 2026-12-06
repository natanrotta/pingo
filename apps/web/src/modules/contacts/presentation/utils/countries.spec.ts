import { describe, expect, it } from "vitest";
import {
  countryOptions,
  dialCodeOf,
  filterCountries,
  flagOf,
} from "./countries";

describe("countryOptions", () => {
  it("names each country with its code and flag, the default first", () => {
    const options = countryOptions("pt-BR", "BR");
    expect(options[0]).toEqual({
      value: "BR",
      label: "Brasil (+55)",
      name: "Brasil",
      dialCode: "+55",
      flag: "🇧🇷",
    });
    expect(options).toContainEqual(
      expect.objectContaining({ value: "PT", label: "Portugal (+351)" }),
    );
    const rest = options.slice(1).map(({ label }) => label);
    expect(rest).toEqual(
      [...rest].sort(new Intl.Collator("pt-BR").compare),
    );
  });

  it("follows the user's language", () => {
    expect(countryOptions("en", "BR")).toContainEqual(
      expect.objectContaining({ value: "DE", label: "Germany (+49)" }),
    );
  });
});

describe("flagOf and dialCodeOf", () => {
  it("draws the flag and the code of a region", () => {
    expect(flagOf("US")).toBe("🇺🇸");
    expect(flagOf("x")).toBe("");
    expect(dialCodeOf("PT")).toBe("+351");
    expect(dialCodeOf("ZZ")).toBe("");
  });
});

describe("filterCountries", () => {
  const options = countryOptions("pt-BR", "BR");

  it("finds a country by name without accents, by region or by code", () => {
    expect(filterCountries(options, "japao").map(({ value }) => value)).toEqual(
      ["JP"],
    );
    expect(filterCountries(options, "us").map(({ value }) => value)).toContain(
      "US",
    );
    expect(
      filterCountries(options, "+351").map(({ value }) => value),
    ).toContain("PT");
    expect(filterCountries(options, " ")).toHaveLength(options.length);
  });
});
