import {
  type CustomFieldValue,
  MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH,
  MAX_CUSTOM_FIELD_TEXT_LENGTH,
} from "@pingo/shared-types";
import { parsePhone } from "@modules/contacts/domain/value-object/phone";
import {
  type FieldShape,
  fitCustomFieldValue,
} from "@modules/custom-fields/domain/value-object/custom-field-value";

/** What Postgres refuses in a text: a NUL, and half of a character. */
const storable = (text: string): string =>
  text.replaceAll("\u0000", "").replace(/\p{Surrogate}/gu, "");

/** A text trimmed, or a number or a boolean in words; nothing otherwise. */
const textOf = (raw: unknown): string =>
  typeof raw === "string"
    ? storable(raw).trim()
    : typeof raw === "number" || typeof raw === "boolean"
      ? String(raw)
      : "";

const cut = (text: string, max: number): string => storable(text.slice(0, max));

const plain = (text: string): string =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const pad = (part: string): string => part.padStart(2, "0");

/** No number a field holds is longer. */
const MAX_NUMBER_LENGTH = 40;

/** A number typed by a person: `R$ 1.234,56`, `1234.56`, `1.500`. A comma with
 *  three digits after it (`1,234`) reads either way, so it is not read; after
 *  a zero (`0.125`) it is never of thousands. */
function numberOf(raw: unknown): number | undefined {
  if (typeof raw === "number") return raw;
  const typed = textOf(raw).replace(/^(-?)\s*R\$\s*/, "$1");
  if (typed.length > MAX_NUMBER_LENGTH) return undefined;
  const text = /^-?[1-9]\d{0,2}(\s\d{3})+([.,]\d+)?$/.test(typed)
    ? typed.replace(/\s/g, "")
    : typed;
  if (!/^-?\d[\d.,]*$/.test(text)) return undefined;
  if (/^-?[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/.test(text)) {
    return Number(text.replace(/\./g, "").replace(",", "."));
  }
  if (
    /^-?[1-9]\d{0,2}(,\d{3})+\.\d+$/.test(text) ||
    /^-?[1-9]\d{0,2}(,\d{3}){2,}$/.test(text)
  ) {
    return Number(text.replace(/,/g, ""));
  }
  if (/^-?[1-9]\d{0,2},\d{3}$/.test(text)) return undefined;
  const number = Number(text.replace(",", "."));
  return Number.isNaN(number) ? undefined : number;
}

/** `2026-01-31` (with or without a time after it) or `31/01/2026`. */
function dayOf(text: string): string | undefined {
  const iso = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?!\d)/.exec(text);
  if (iso) return `${iso[1]}-${pad(iso[2]!)}-${pad(iso[3]!)}`;
  const typed = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?!\d)/.exec(text);
  return typed ? `${typed[3]}-${pad(typed[2]!)}-${pad(typed[1]!)}` : undefined;
}

/** `14:30`, `2:30 PM`, `9h30`, `9h`, or the time of a date. */
function hourOf(text: string): string | undefined {
  const time =
    /^(?:(?:\d{4}-\d{2}-\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4})[T ])?(\d{1,2})(?::(\d{2})(?::\d{2})?|h(\d{2})?)(?:\s?([ap])\.?m\b)?/i.exec(
      text,
    );
  if (!time) return undefined;
  const half = time[4]?.toLowerCase();
  const hour = half
    ? (Number(time[1]) % 12) + (half === "p" ? 12 : 0)
    : Number(time[1]);
  return `${pad(String(hour))}:${time[2] ?? time[3] ?? "00"}`;
}

/** It comes from outside and the field holds HTML: every mark is escaped, a
 *  line is a paragraph. */
const htmlOf = (text: string): string =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .split(/\r?\n/)
    .map((line) => `<p>${line}</p>`)
    .join("");

/** The marks count too: the text gives way until the whole fits. */
function cutHtmlOf(text: string): string {
  let kept = cut(text, MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH);
  while (htmlOf(kept).length > MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH) {
    kept = cut(kept, Math.floor(kept.length * 0.9));
  }
  return htmlOf(kept);
}

/** The ids of the options named by their labels, whatever the case and the
 *  accents; undefined when one is not of the field. */
function optionsOf(field: FieldShape, raw: unknown): string[] | undefined {
  const offered = field.options.filter((option) => !option.isArchived);
  const idOf = (label: string): string | undefined =>
    offered.find(
      (option) => option.id === label || plain(option.label) === plain(label),
    )?.id;
  const whole = Array.isArray(raw) ? undefined : idOf(textOf(raw));
  if (whole) return [whole];
  const labels = (
    Array.isArray(raw) ? raw.map(textOf) : textOf(raw).split(/[,;|\n]/)
  )
    .map((label) => label.trim())
    .filter(Boolean);
  const ids = labels.map(idOf);
  return ids.every((id) => id !== undefined) ? ids : undefined;
}

function candidateOf(field: FieldShape, raw: unknown): unknown {
  const text = Array.isArray(raw)
    ? raw.map(textOf).filter(Boolean).join(", ")
    : textOf(raw);
  switch (field.type) {
    case "TEXT":
      return cut(text, MAX_CUSTOM_FIELD_TEXT_LENGTH);
    case "RICH_TEXT":
      return text && cutHtmlOf(text);
    case "NUMBER":
      return numberOf(raw);
    case "MONETARY": {
      const amount = numberOf(raw);
      return amount === undefined ? undefined : Math.round(amount * 100);
    }
    case "PHONE":
      return parsePhone(text)?.e164;
    case "OPTION": {
      const ids = optionsOf(field, raw);
      return ids?.length === 1 ? ids[0] : undefined;
    }
    case "MULTI_OPTION":
      return optionsOf(field, raw);
    case "DATE":
      return dayOf(text);
    case "HOUR":
      return hourOf(text);
  }
}

const isBlank = (raw: unknown): boolean =>
  raw === undefined ||
  raw === null ||
  (typeof raw === "string" && raw.trim() === "") ||
  (Array.isArray(raw) && raw.every(isBlank));

/**
 * A value of a submission as the field stores it: `null` when there is none,
 * `undefined` when it does not fit. A sender knows nothing of ids nor of
 * cents: options come by their label, money in reais, dates and hours as a
 * person writes them.
 */
export function readWebhookCustomValue(
  field: FieldShape,
  raw: unknown,
): CustomFieldValue | null | undefined {
  if (isBlank(raw)) return null;
  // `null` here would clear the answer; what came just does not fit.
  return fitCustomFieldValue(field, candidateOf(field, raw)) ?? undefined;
}
