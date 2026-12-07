import { TAG_COLORS, type TagColor } from "@pingo/shared-types";
import type { DealCard, DealTag } from "@/modules/pipeline/domain/entities/Pipeline";
import { formatPhoneDisplay } from "@/shared/utils/phone";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Whole days in the stage: 0 the first day. */
export const daysInStage = (enteredAt: string, now: number): number =>
  Math.max(0, Math.floor((now - new Date(enteredAt).getTime()) / DAY_MS));

/** The time in the stage as the card writes it: hours the first day, days
 *  up to two weeks, then weeks. */
export type StageAge = { unit: "now" | "hours" | "days" | "weeks"; count: number };

export const stageAge = (enteredAt: string, now: number): StageAge => {
  const elapsed = Math.max(0, now - new Date(enteredAt).getTime());
  const hours = Math.floor(elapsed / HOUR_MS);
  if (hours < 1) return { unit: "now", count: 0 };
  if (hours < 24) return { unit: "hours", count: hours };
  const days = Math.floor(elapsed / DAY_MS);
  if (days < 14) return { unit: "days", count: days };
  return { unit: "weeks", count: Math.floor(days / 7) };
};

/** Neutral under 3 days, the accent from 3 to 6, red from 7 on. */
export type StageAgeTone = "neutral" | "accent" | "danger";

export const stageAgeTone = (days: number): StageAgeTone =>
  days >= 7 ? "danger" : days >= 3 ? "accent" : "neutral";

export const STAGE_AGE_COLORS: Record<StageAgeTone, string> = {
  neutral: "text.muted",
  accent: "status.warning.fg",
  danger: "status.error.fg",
};

/** The contact's tags and the deal's, each once (the contact's first). */
export const dealTagsOf = (deal: DealCard): DealTag[] => {
  const seen = new Set<string>();
  return [...deal.contactTags, ...deal.dealTags].filter((tag) => {
    if (seen.has(tag.id)) return false;
    seen.add(tag.id);
    return true;
  });
};

/** Up to `max` tags shown, and how many more there are. */
export const visibleTags = (
  deal: DealCard,
  max = 2,
): { shown: DealTag[]; hidden: number } => {
  const tags = dealTagsOf(deal);
  return { shown: tags.slice(0, max), hidden: Math.max(0, tags.length - max) };
};

/** The card's second line: the e-mail, or else the phone. */
export const contactLineOf = (deal: DealCard): string | null =>
  deal.contact.email ??
  (deal.contact.phone ? formatPhoneDisplay(deal.contact.phone) : null);

/** A color of the tag palette for a name, always the same one, so a contact
 *  is told apart at a glance. Gray is left to tags. */
export const avatarColorOf = (name: string): TagColor => {
  const colors = TAG_COLORS.filter((color) => color !== "gray");
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length] ?? "blue";
};
