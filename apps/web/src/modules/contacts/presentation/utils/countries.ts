import {
  getCountries,
  getCountryCallingCode,
  type CountryCode,
} from "libphonenumber-js/min";

export interface CountryOption {
  /** ISO 3166 region (`BR`). */
  value: string;
  /** "Brasil (+55)". */
  label: string;
  /** "Brasil". */
  name: string;
  /** "+55". */
  dialCode: string;
  /** "🇧🇷". */
  flag: string;
}

/** The emoji flag of a region: its two letters as regional indicators. */
export function flagOf(country: string): string {
  return /^[A-Z]{2}$/.test(country)
    ? String.fromCodePoint(
        ...[...country].map((letter) => 0x1f1a5 + letter.charCodeAt(0)),
      )
    : "";
}

/** "+55" for `BR`; empty for a region libphonenumber does not know. */
export function dialCodeOf(country: string): string {
  return (getCountries() as string[]).includes(country)
    ? `+${getCountryCallingCode(country as CountryCode)}`
    : "";
}

/** Every country a phone can be read in, by its name in the user's language;
 *  the one chosen by default comes first. */
export function countryOptions(
  language: string,
  first: string,
): CountryOption[] {
  const names = new Intl.DisplayNames([language], { type: "region" });
  const options = getCountries().map((country) => {
    const name = names.of(country) ?? country;
    const dialCode = `+${getCountryCallingCode(country)}`;
    return {
      value: country,
      label: `${name} (${dialCode})`,
      name,
      dialCode,
      flag: flagOf(country),
    };
  });
  const collator = new Intl.Collator(language);
  options.sort((a, b) =>
    a.value === first
      ? -1
      : b.value === first
        ? 1
        : collator.compare(a.label, b.label),
  );
  return options;
}

const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();

/** The countries whose name, region or code has the search ("bra", "55",
 *  "+351"), accents ignored. */
export function filterCountries(
  options: readonly CountryOption[],
  search: string,
): CountryOption[] {
  const query = fold(search.trim());
  if (!query) return [...options];
  const digits = query.replace(/^\+/, "");
  return options.filter(
    ({ value, name, dialCode }) =>
      fold(name).includes(query) ||
      value.toLowerCase() === query ||
      (/^\d+$/.test(digits) && dialCode.slice(1).startsWith(digits)),
  );
}
