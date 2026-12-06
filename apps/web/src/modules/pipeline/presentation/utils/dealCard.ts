import type { DealCard, DealTag } from "@/modules/pipeline/domain/entities/Pipeline";
import { formatPhoneDisplay } from "@/shared/utils/phone";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days in the stage: 0 the first day. */
export const daysInStage = (enteredAt: string, now: number): number =>
  Math.max(0, Math.floor((now - new Date(enteredAt).getTime()) / DAY_MS));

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
