import {
  type CustomFieldOptionDTO,
  type CustomFieldType,
  type CustomFieldValue,
  MAX_CUSTOM_FIELD_CENTS,
  MAX_CUSTOM_FIELD_NUMBER,
  MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH,
  MAX_CUSTOM_FIELD_TEXT_LENGTH,
} from "@pingo/shared-types";

/** What a value is checked against. */
export interface FieldShape {
  type: CustomFieldType;
  options: CustomFieldOptionDTO[];
}

/** An answer to store; `null` clears it. `type` is the field's when it was
 *  checked: a field that changed since refuses it. */
export interface CustomValueWrite {
  fieldId: string;
  type: CustomFieldType;
  value: CustomFieldValue | null;
}

/** The templates and answers a record is created with, already checked. */
export interface NewRecordFields {
  templateIds: string[];
  values: CustomValueWrite[];
}

const E164 = /^\+[1-9]\d{7,14}$/;
const HOUR = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const hasOptions = (type: CustomFieldType): boolean =>
  type === "OPTION" || type === "MULTI_OPTION";

const isDay = (value: string): boolean => {
  if (!DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

const isBlank = (value: unknown): boolean =>
  value === null ||
  value === undefined ||
  (typeof value === "string" && value.trim() === "") ||
  (Array.isArray(value) && value.length === 0);

/** HTML with no text in it (`<p></p>`) is blank. */
const isBlankHtml = (html: string): boolean =>
  html
    .replace(/<[^<>]*>/g, "")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .trim() === "";

/**
 * The value as it is stored, `null` when it is blank and `undefined` when it
 * does not fit the field. An archived option only fits where it is already the
 * answer (`current`).
 */
export function fitCustomFieldValue(
  field: FieldShape,
  value: unknown,
  current: CustomFieldValue | null = null,
): CustomFieldValue | null | undefined {
  if (isBlank(value)) return null;
  const kept = Array.isArray(current) ? current : [current];
  const pickable = (id: unknown): boolean =>
    field.options.some(
      (option) =>
        option.id === id && (!option.isArchived || kept.includes(option.id)),
    );

  if (field.type === "NUMBER") {
    return typeof value === "number" &&
      Number.isFinite(value) &&
      Math.abs(value) <= MAX_CUSTOM_FIELD_NUMBER
      ? value
      : undefined;
  }
  if (field.type === "MONETARY") {
    return Number.isInteger(value) &&
      (value as number) >= 0 &&
      (value as number) <= MAX_CUSTOM_FIELD_CENTS
      ? (value as number)
      : undefined;
  }
  if (field.type === "MULTI_OPTION") {
    if (!Array.isArray(value) || !value.every(pickable)) return undefined;
    // In the field's order, each once.
    return field.options.map(({ id }) => id).filter((id) => value.includes(id));
  }

  if (typeof value !== "string") return undefined;
  switch (field.type) {
    case "TEXT": {
      const text = value.trim();
      return text.length <= MAX_CUSTOM_FIELD_TEXT_LENGTH ? text : undefined;
    }
    case "RICH_TEXT":
      if (isBlankHtml(value)) return null;
      return value.length <= MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH
        ? value
        : undefined;
    case "PHONE":
      return E164.test(value) ? value : undefined;
    case "OPTION":
      return pickable(value) ? value : undefined;
    case "DATE":
      return isDay(value) ? value : undefined;
    case "HOUR":
      return HOUR.test(value) ? value : undefined;
  }
}
