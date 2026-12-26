import { formatCreatedDate } from "@/shared/utils/date";
import type { StatusTone } from "@/shared/components/ui/StatusBadge";
import type {
  EmailCampaign,
  EmailCampaignStatus,
  EmailQuota,
  EmailRecipientStatus,
  EmailRecipientEventType,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { formatSchedule } from "@/shared/utils/scheduleInput";

export const RECIPIENT_TONES: Record<EmailRecipientStatus | EmailRecipientEventType, StatusTone> = {
  QUEUED: "neutral",
  SENDING: "info",
  OPENED: "success",
  CLICKED: "success",
  UNSUBSCRIBED: "warning",
  SENT: "info",
  DELIVERED: "success",
  BOUNCED: "error",
  COMPLAINED: "error",
  FAILED: "error",
  SUPPRESSED: "warning",
  SKIPPED: "neutral",
};

/** Statuses of a recipient whose e-mail left. */
const SENT: EmailRecipientStatus[] = ["SENT", "DELIVERED", "BOUNCED", "COMPLAINED"];

export const sentCount = (campaign: Pick<EmailCampaign, "counts">): number =>
  SENT.reduce((sum, status) => sum + campaign.counts[status], 0);

/** The tone of a campaign's ring: its state. */
export const CAMPAIGN_RING_TONES: Record<EmailCampaignStatus, StatusTone> = {
  DRAFT: "neutral",
  SCHEDULED: "neutral",
  SENDING: "info",
  PAUSED: "warning",
  COMPLETED: "success",
  CANCELED: "neutral",
};

/** From 0 to 1: what was sent of the audience. */
export const sentShare = (campaign: Pick<EmailCampaign, "counts">): number =>
  campaign.counts.total === 0 ? 0 : sentCount(campaign) / campaign.counts.total;

export const CAMPAIGN_TONES: Record<EmailCampaignStatus, StatusTone> = {
  DRAFT: "neutral",
  SCHEDULED: "scheduled",
  SENDING: "info",
  PAUSED: "warning",
  COMPLETED: "success",
  CANCELED: "error",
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

/** When the campaign went out (or goes, when scheduled); `null` for a draft. */
export const sentAtOf = (
  campaign: Pick<EmailCampaign, "startedAt" | "scheduledAt">,
): string | null => campaign.startedAt ?? campaign.scheduledAt;

/** What the list of campaigns is narrowed by. */
export interface CampaignListFilter {
  search: string;
  status: EmailCampaignStatus | null;
  templateId: string | null;
  /** The browser's day bounds, as instants; null when that end is open. */
  sentFrom: string | null;
  sentTo: string | null;
}

export const NO_CAMPAIGN_LIST_FILTER: CampaignListFilter = {
  search: "",
  status: null,
  templateId: null,
  sentFrom: null,
  sentTo: null,
};

/** The campaigns that match: by name (any case), status, template and the
 *  day they went out. A campaign that did not go out has no day. */
export function filterCampaigns(
  campaigns: EmailCampaign[],
  filter: CampaignListFilter,
): EmailCampaign[] {
  const term = filter.search.trim().toLocaleLowerCase();
  const hasDays = filter.sentFrom !== null || filter.sentTo !== null;
  return campaigns.filter((campaign) => {
    if (term && !campaign.name.toLocaleLowerCase().includes(term)) return false;
    if (filter.status && campaign.status !== filter.status) return false;
    if (filter.templateId && campaign.templateId !== filter.templateId) return false;
    if (hasDays) {
      const at = sentAtOf(campaign);
      if (!at) return false;
      if (filter.sentFrom && at < filter.sentFrom) return false;
      if (filter.sentTo && at > filter.sentTo) return false;
    }
    return true;
  });
}

/** "01/12": the day of a moment, in the user's language. */
export const shortDay = (iso: string) =>
  formatCreatedDate(iso, { day: "2-digit", month: "2-digit" });

/** "02/12, 09:00": the day and time of a moment. */
export const shortDayTime = (iso: string) =>
  formatCreatedDate(iso, {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
