import i18n from "@/shared/i18n";

/** Money is kept in cents and shown in reais, in the reader's language. */
const CURRENCY = "BRL";

/** "R$ 1.234,56", or "1.234,56" without the symbol. */
export function formatCents(cents: number, withSymbol = true): string {
  return new Intl.NumberFormat(i18n.language || "pt-BR", {
    ...(withSymbol ? { style: "currency", currency: CURRENCY } : {}),
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

/** "R$ 1,2 mil", for the tight room of a card. */
export function formatCentsCompact(cents: number): string {
  return new Intl.NumberFormat(i18n.language || "pt-BR", {
    style: "currency",
    currency: CURRENCY,
    notation: cents >= 1_000_000 ? "compact" : "standard",
    maximumFractionDigits: cents >= 1_000_000 ? 1 : 2,
    minimumFractionDigits: 0,
  }).format(cents / 100);
}

/** What was typed as cents: its digits read right to left ("1234" is
 *  R$ 12,34), at most `max`; nothing typed is `null`. */
export function centsFromTyped(text: string, max: number): number | null {
  const digits = text.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  if (digits === "") return null;
  return Math.min(Number(digits.slice(0, 16)), max);
}
