import i18n from "@/shared/i18n";
import { parsePhoneNumberFromString } from "libphonenumber-js/min";
import {
  type CustomFieldType,
  MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH,
} from "@pingo/shared-types";
import type {
  CustomField,
  CustomFieldValue,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { dialCodeOf } from "@/shared/utils/countries";
import { formatCents } from "@/shared/utils/money";
import { formatFullPhone, unformatPhone } from "@/shared/utils/phone";
import { readTypedPhone, type TypedPhone } from "@/shared/utils/phoneInput";

type Value = CustomFieldValue | null | undefined;

/** Why an answer is not taken; the i18n key is `errors.<this>`. */
export type FieldProblem = "required" | "invalid";

export const hasOptions = (type: CustomFieldType): boolean =>
  type === "OPTION" || type === "MULTI_OPTION";

export const isBlank = (value: Value): boolean =>
  value === null ||
  value === undefined ||
  (typeof value !== "number" && value.length === 0) ||
  (typeof value === "string" && value.trim() === "");

/** The same answer; blanks are all alike, and the order of options says
 *  nothing. */
export function isSameValue(a: Value, b: Value): boolean {
  if (isBlank(a) || isBlank(b)) return isBlank(a) && isBlank(b);
  return Array.isArray(a) && Array.isArray(b)
    ? JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
    : a === b;
}

export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000-"))
    return false;
  const day = new Date(value + "T00:00:00Z");
  return Number.isFinite(day.getTime()) && day.toISOString().startsWith(value);
}

/** Partially typed values stay in the form until the user finishes them. */
export function isValidValue(type: CustomFieldType, value: Value): boolean {
  if (typeof value !== "string" || isBlank(value)) return true;
  if (type === "DATE") return isDay(value);
  if (type === "HOUR") return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (type === "PHONE")
    return parsePhoneNumberFromString(value)?.isPossible() ?? false;
  if (type === "RICH_TEXT")
    return value.length <= MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH;
  return true;
}

const DEFAULT_COUNTRY = "BR";

/** An E.164 answer as the phone field shows it. */
export const typedPhoneOf = (value: Value): TypedPhone =>
  typeof value === "string"
    ? readTypedPhone(value, DEFAULT_COUNTRY)
    : { country: DEFAULT_COUNTRY, number: "" };

/** What the phone field has, as an answer. */
export function phoneValueOf({ country, number }: TypedPhone): string | null {
  const digits = unformatPhone(number);
  return digits ? `${dialCodeOf(country)}${digits}` : null;
}

/** An answer in words, to read. */
export function displayValue(
  field: Pick<CustomField, "type" | "options">,
  value: CustomFieldValue,
): string {
  const labelOf = (id: string) =>
    field.options.find((option) => option.id === id)?.label ?? id;
  if (Array.isArray(value)) return value.map(labelOf).join(", ");
  if (typeof value === "number")
    return field.type === "MONETARY"
      ? formatCents(value)
      : value.toLocaleString(i18n.language || "pt-BR");
  switch (field.type) {
    case "OPTION":
      return labelOf(value);
    case "PHONE":
      return formatFullPhone(value);
    case "DATE":
      // A day has no time zone: read as UTC, shown as UTC.
      return new Date(`${value}T00:00:00Z`).toLocaleDateString(
        i18n.language || "pt-BR",
        {
          timeZone: "UTC",
        },
      );
    case "RICH_TEXT":
      return (
        new DOMParser().parseFromString(value, "text/html").body.textContent ??
        ""
      );
    default:
      return value;
  }
}
