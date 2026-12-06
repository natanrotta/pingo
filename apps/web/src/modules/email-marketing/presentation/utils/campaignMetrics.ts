import { EMAIL_AB_MIN_DELIVERED } from "@pingo/shared-types";
import i18n from "@/shared/i18n";
import type {
  EmailAbComparisonRow,
  EmailCampaign,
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

/** The problems, in the order the panel shows them. */
export const PROBLEMS = [
  "bounced",
  "complained",
  "failed",
  "suppressed",
  "unsubscribed",
] as const;
export type EmailProblem = (typeof PROBLEMS)[number];

/** Each problem with its count and its share of what was sent. */
export function problemsOf(
  metrics: EmailCampaignMetrics,
): { key: EmailProblem; count: number; rate: EmailRate }[] {
  return PROBLEMS.map((key) => ({
    key,
    count: metrics[key],
    rate: metrics.sent > 0 ? metrics[key] / metrics.sent : null,
  }));
}

/**
 * The variation with the best click rate (clicked ÷ delivered), or `null`:
 * only when there are two or more, every one has at least
 * `EMAIL_AB_MIN_DELIVERED` delivered (below it, it is noise), and one is
 * ahead (a tie has no winner).
 */
export function bestClickVariation(rows: EmailAbComparisonRow[]): string | null {
  if (rows.length < 2) return null;
  if (rows.some((row) => row.metrics.delivered < EMAIL_AB_MIN_DELIVERED)) {
    return null;
  }
  const sorted = [...rows].sort(
    (a, b) => (b.metrics.rates.clicked ?? 0) - (a.metrics.rates.clicked ?? 0),
  );
  const [first, second] = sorted;
  if (!first || !second) return null;
  return (first.metrics.rates.clicked ?? 0) > (second.metrics.rates.clicked ?? 0)
    ? first.campaignId
    : null;
}

/** Events keep arriving this long after the last change. */
const RECENT_MS = 10 * 60 * 1000;

/** Whether the numbers still move: being sent, or an event in the last 10
 *  minutes (opens and clicks come for days, mostly in the first ones). */
export function isCampaignLive(
  campaign: Pick<EmailCampaign, "status" | "metrics">,
  now = Date.now(),
): boolean {
  if (campaign.status === "SENDING") return true;
  const last = campaign.metrics.lastActivityAt;
  return last !== null && now - new Date(last).getTime() < RECENT_MS;
}
