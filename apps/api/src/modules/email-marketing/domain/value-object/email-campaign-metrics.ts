import type {
  EmailCampaignCountsDTO,
  EmailCampaignMetricsDTO,
  EmailRate,
} from "@pingo/shared-types";

/** What a campaign's recipients went through, beyond their status: each a
 *  count of rows whose date is set (an event sets it once). */
export interface EmailCampaignTally {
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  unsubscribed: number;
  /** The newest change of a recipient. */
  lastActivityAt: Date | null;
}

export const emptyCampaignTally = (): EmailCampaignTally => ({
  sent: 0,
  delivered: 0,
  opened: 0,
  clicked: 0,
  unsubscribed: 0,
  lastActivityAt: null,
});

/** `part ÷ whole`, or `null` when there is nothing to divide by. */
export const rateOf = (part: number, whole: number): EmailRate =>
  whole > 0 ? part / whole : null;

/**
 * The funnel and its rates: delivered of sent, opened and clicked of
 * delivered, clicked of opened. The problems are statuses (a recipient is
 * counted under one only); the funnel steps are dates (a complaint after
 * a delivery still counts as delivered).
 */
export function campaignMetrics(
  counts: EmailCampaignCountsDTO,
  tally: EmailCampaignTally,
): EmailCampaignMetricsDTO {
  return {
    audience: counts.total,
    sent: tally.sent,
    delivered: tally.delivered,
    opened: tally.opened,
    clicked: tally.clicked,
    bounced: counts.BOUNCED,
    complained: counts.COMPLAINED,
    failed: counts.FAILED,
    suppressed: counts.SUPPRESSED,
    unsubscribed: tally.unsubscribed,
    skipped: counts.SKIPPED,
    rates: {
      delivered: rateOf(tally.delivered, tally.sent),
      opened: rateOf(tally.opened, tally.delivered),
      clicked: rateOf(tally.clicked, tally.delivered),
      clickedOfOpened: rateOf(tally.clicked, tally.opened),
    },
    lastActivityAt: tally.lastActivityAt?.toISOString() ?? null,
  };
}
