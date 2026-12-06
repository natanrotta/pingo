import i18n from "@/shared/i18n";
import type {
  EmailCampaignMetrics,
  EmailRate,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";

/** "42,1%" in the user's language; "—" when there is nothing to divide. */
export function formatRate(rate: EmailRate): string {
  if (rate === null) return "—";
  return new Intl.NumberFormat(i18n.language || "pt-BR", {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(rate);
}

/** The problems, in the order the summary shows them. */
export const PROBLEMS = [
  "bounced",
  "complained",
  "failed",
  "suppressed",
  "unsubscribed",
  "skipped",
] as const;
export type EmailProblem = (typeof PROBLEMS)[number];

/** Each problem with its count, and all of them as a share of what was sent
 *  (`null` before anything was sent). */
export function problemsOf(metrics: EmailCampaignMetrics): {
  items: { key: EmailProblem; count: number }[];
  share: EmailRate;
} {
  const items = PROBLEMS.map((key) => ({ key, count: metrics[key] }));
  const total = items.reduce((sum, item) => sum + item.count, 0);
  return { items, share: metrics.sent > 0 ? total / metrics.sent : null };
}
