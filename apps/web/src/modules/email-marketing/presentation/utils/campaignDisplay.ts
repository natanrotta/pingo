import type { DataTableGroup } from "@/shared/components/ui/DataTable";
import type { StatusTone } from "@/shared/components/ui/StatusBadge";
import type {
  EmailCampaign,
  EmailCampaignStatus,
  EmailQuota,
  EmailRecipientStatus,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { formatSchedule } from "./scheduleInput";

/** Statuses of a recipient whose e-mail left. */
const SENT: EmailRecipientStatus[] = ["SENT", "DELIVERED", "BOUNCED", "COMPLAINED"];

export const sentCount = (campaign: Pick<EmailCampaign, "counts">): number =>
  SENT.reduce((sum, status) => sum + campaign.counts[status], 0);

/** From 0 to 1: what was sent of the audience. */
export const sentShare = (campaign: Pick<EmailCampaign, "counts">): number =>
  campaign.counts.total === 0 ? 0 : sentCount(campaign) / campaign.counts.total;

export const CAMPAIGN_TONES: Record<EmailCampaignStatus, StatusTone> = {
  DRAFT: "neutral",
  SCHEDULED: "info",
  SENDING: "info",
  PAUSED: "warning",
  COMPLETED: "success",
  CANCELED: "neutral",
};

/** The line under the status: when a scheduled one starts, that a sending
 *  one waits for tomorrow's quota, why one is paused. An i18n key of
 *  `emailMarketing` and its values, or `null`. */
export function campaignSubtitle(
  campaign: Pick<EmailCampaign, "status" | "scheduledAt" | "pausedReason">,
  quota: Pick<EmailQuota, "remaining" | "resetsAt"> | undefined,
): { key: string; values?: Record<string, string> } | null {
  if (campaign.status === "SCHEDULED" && campaign.scheduledAt) {
    return {
      key: "campaigns.startsAt",
      values: formatSchedule(campaign.scheduledAt),
    };
  }
  if (campaign.status === "SENDING" && quota && quota.remaining <= 0) {
    return {
      key: "campaigns.waitingQuota",
      values: { time: formatSchedule(quota.resetsAt).time },
    };
  }
  if (campaign.status === "PAUSED" && campaign.pausedReason) {
    return { key: `campaigns.pausedReason.${campaign.pausedReason}` };
  }
  return null;
}

/** The tests, each with its variations by letter, then the campaigns of no
 *  test (key `single`). */
export function groupByTest(
  campaigns: EmailCampaign[],
  noTestLabel: string,
): DataTableGroup<EmailCampaign>[] {
  const tests = new Map<string, DataTableGroup<EmailCampaign>>();
  const single: EmailCampaign[] = [];
  for (const campaign of campaigns) {
    if (!campaign.abTest) {
      single.push(campaign);
      continue;
    }
    const group: DataTableGroup<EmailCampaign> = tests.get(campaign.abTest.id) ?? {
      key: campaign.abTest.id,
      label: campaign.abTest.name,
      rows: [],
    };
    group.rows.push(campaign);
    tests.set(campaign.abTest.id, group);
  }
  const groups = [...tests.values()].map((group) => ({
    ...group,
    rows: [...group.rows].sort((a, b) =>
      (a.abTest?.label ?? "").localeCompare(b.abTest?.label ?? ""),
    ),
  }));
  return single.length > 0
    ? [...groups, { key: "single", label: noTestLabel, rows: single }]
    : groups;
}
