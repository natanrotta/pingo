import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import { maskPhoneBr, unformatPhone } from "@/shared/utils/phone";

/** The longest number E.164 allows, without the country code's digits. */
const MAX_DIGITS = 15;
/** A Brazilian mobile: area code and nine digits. */
const MAX_BR_DIGITS = 11;

/** The shape of a Brazilian number, as the field's placeholder. Any other
 *  country gets plain digits, so it has no mask to show. */
export const BR_PHONE_PLACEHOLDER = "(00) 00000-0000";

export interface TypedPhone {
  country: string;
  number: string;
}

/**
 * The number as the field shows it while typed. Brazil gets its mask; any
 * other country keeps only the digits. A number that starts with `+` carries
 * its own country: when libphonenumber reads one, the field switches to it
 * and keeps the national part.
 */
export function readTypedPhone(raw: string, country: string): TypedPhone {
  if (raw.trimStart().startsWith("+")) {
    const parsed = parsePhoneNumberFromString(raw);
    if (parsed?.country) {
      return {
        country: parsed.country,
        number: formatNational(parsed.nationalNumber, parsed.country),
      };
    }
  }
  return { country, number: formatNational(raw, country) };
}

/** The national digits of a number in the field's layout for the country. */
export function formatNational(raw: string, country: string): string {
  const digits = unformatPhone(raw);
  if (country !== "BR") return digits.slice(0, MAX_DIGITS);
  // A Brazilian number pasted with its 55 in front.
  const local =
    digits.length > MAX_BR_DIGITS && digits.startsWith("55")
      ? digits.slice(2)
      : digits;
  return maskPhoneBr(local.slice(0, MAX_BR_DIGITS));
}
