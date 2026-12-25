// ------------------------------------------------------------------
// E-mail marketing — the account's MillionSend connection and its
// HTML templates.
// ------------------------------------------------------------------

import type { ContactCampaignFilterDTO, TagMatch } from "./contacts.js";
import { escapeHtml, type EmailMissingVariableDTO } from "./email-variables.js";
import { SCHEDULE_WINDOW } from "./schedule.js";

export const EMAIL_CONNECTION_STATUSES = [
  "ACTIVE",
  "INVALID",
  "PAUSED",
] as const;

/** `INVALID`: MillionSend refused the key at the last check. `PAUSED`:
 *  MillionSend refused to send for the account (`pausedReason`); a test of
 *  the connection makes it ACTIVE again. */
export type EmailConnectionStatus = (typeof EMAIL_CONNECTION_STATUSES)[number];

/** Sends a day when MillionSend does not say its plan's limit. */
export const DEFAULT_EMAIL_DAILY_LIMIT = 100;

export const EMAIL_TEMPLATE_LIMITS = {
  name: 120,
  subject: 200,
  /** Of the HTML, in UTF-8 bytes. */
  htmlBytes: 512 * 1024,
} as const;

/** The MillionSend events Pingo's webhook subscribes to. `email.prefetched`
 *  is opt-in at MillionSend: it retracts a click a machine made. */
export const EMAIL_WEBHOOK_EVENTS = [
  "email.sent",
  "email.delivered",
  "email.bounced",
  "email.complained",
  "email.failed",
  "email.suppressed",
  "email.opened",
  "email.clicked",
  "email.prefetched",
  "deliverability.warning",
  "deliverability.paused",
  "quota.reached",
  "quota.paused",
] as const;
export type EmailWebhookEvent = (typeof EMAIL_WEBHOOK_EVENTS)[number];

/** What MillionSend also tells and Pingo does not subscribe to (shown on the
 *  connection screen). */
export const EMAIL_WEBHOOK_UNUSED_EVENTS = [
  "email.scheduled",
  "email.delivery_delayed",
  "email.received",
  "quota.warning",
  "contact.*",
  "suppression.*",
  "inbox.*",
] as const;

/** Why the webhook is not registered at MillionSend. */
export const EMAIL_WEBHOOK_PROBLEMS = [
  /** `API_PUBLIC_URL` is not a public https URL MillionSend can reach. */
  "public_url_unusable",
  /** The stored key does not open here. */
  "key_unreadable",
  /** MillionSend did not answer. */
  "provider_unavailable",
  /** MillionSend refused it (`problemReason`, its error name). */
  "provider_rejected",
] as const;
export type EmailWebhookProblem = (typeof EMAIL_WEBHOOK_PROBLEMS)[number];

/** Pingo's signed webhook at MillionSend, which feeds the metrics. */
export interface EmailWebhookStatusDTO {
  /** Where MillionSend posts the events (it carries the connection id, not
   *  the secret); `null` when the API's public URL cannot be reached. */
  url: string | null;
  /** `null`: not registered (see `problem`). */
  registeredAt: string | null;
  /** The last signed event that arrived. */
  lastEventAt: string | null;
  problem: EmailWebhookProblem | null;
  /** MillionSend's error name with `provider_rejected`. */
  problemReason: string | null;
}

/** MillionSend said the team's bounce or complaint rate is at risk
 *  (`warning`) or past the line where it refuses new sends (`paused`). */
export interface EmailDeliverabilityAlertDTO {
  kind: "warning" | "paused";
  /** MillionSend's name of the rate (`bounce_rate`, `complaint_rate`). */
  metric: string;
  rate: number | null;
  limit: number | null;
  at: string;
}

/** `GET /email-marketing/connection` 200 (`null` when not connected). The key
 *  itself never comes back: only its last 4 characters. */
export interface EmailConnectionDTO {
  apiKeyLast4: string;
  fromName: string;
  fromEmail: string;
  replyTo: string | null;
  /** The MillionSend domain of `fromEmail`. */
  domain: string;
  domainVerifiedAt: string | null;
  /** The sends a day Pingo makes: the user's choice, 1 to `planDailyLimit`. */
  dailyLimit: number;
  /** The daily quota of the MillionSend plan, read when the key is saved and
   *  at each "Testar conexão". */
  planDailyLimit: number;
  status: EmailConnectionStatus;
  /** MillionSend's error name when it paused the sends (`PAUSED`), or
   *  `deliverability_paused` when its webhook said so. */
  pausedReason: string | null;
  webhook: EmailWebhookStatusDTO;
  /** The last deliverability event of the webhook. */
  deliverabilityAlert: EmailDeliverabilityAlertDTO | null;
  createdAt: string;
  updatedAt: string;
}

/** The label of the tracking host Pingo asks for: `links.<domain>`. */
export const EMAIL_TRACKING_SUBDOMAIN = "links";

/** A DNS record of the sender's domain, as MillionSend checks it
 *  (`status`: `not_started`, `pending`, `verified` or `failed`). */
export interface EmailDnsRecordDTO {
  name: string;
  type: string;
  value: string;
  status: string;
}

/** `GET` and `POST /email-marketing/connection/tracking` 200: open and click
 *  tracking of the sender's domain. Opens and clicks are recorded only once
 *  both are on and the tracking CNAME resolves (`active`). */
export interface EmailTrackingDTO {
  domain: string;
  openTracking: boolean;
  clickTracking: boolean;
  subdomain: string | null;
  /** The CNAME to add at the DNS provider; `null` until a subdomain is set. */
  record: EmailDnsRecordDTO | null;
  active: boolean;
}

/** `PUT /email-marketing/connection` body: connects, or replaces the key. */
export interface SaveEmailConnectionRequestDTO {
  apiKey: string;
  fromName: string;
  fromEmail: string;
  replyTo?: string | null;
}

/** `PATCH /email-marketing/connection` body: what is absent stays; `null`
 *  clears the reply-to. */
export interface UpdateEmailSenderRequestDTO {
  fromName?: string;
  fromEmail?: string;
  replyTo?: string | null;
  /** An integer from 1 (else 422 `VALIDATION_ERROR`) to the connection's
   *  `planDailyLimit` (else 422 `EMAIL_DAILY_LIMIT_ABOVE_PLAN`). */
  dailyLimit?: number;
}

/** `details` of a 422 `EMAIL_DAILY_LIMIT_ABOVE_PLAN`. */
export interface EmailDailyLimitAbovePlanDetails {
  /** The plan's daily quota: the most `dailyLimit` takes. */
  max: number;
}

/** `POST /email-marketing/connection/test` 200. */
export interface EmailConnectionCheckDTO {
  ok: true;
  domain: string;
  /** The plan's daily quota MillionSend gave now (stored as the
   *  connection's `planDailyLimit`). */
  dailyLimit: number;
  sentToday: number;
  /** When MillionSend starts counting the day again. */
  resetsAt: string | null;
}

/** `details` of a 422 `EMAIL_PROVIDER_REJECTED`. */
export interface EmailProviderRejectedDetails {
  /** MillionSend's error name (`daily_quota_exceeded`), or `http_<status>`. */
  reason: string;
  status: number;
}

/** `details` of a 422 `EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED`. */
export interface EmailDomainNotVerifiedDetails {
  /** The domains of the key that can send campaigns. */
  sendingDomains: string[];
}

/** A name, a subject and the HTML, filled with each contact's data: every
 *  campaign e-mail gets the unsubscribe footer appended when it is sent. */
export interface EmailTemplateDTO {
  id: string;
  name: string;
  subject: string;
  /** Sanitized when saved. */
  html: string;
  /** Campaigns made with it (a started one keeps its own copy). */
  campaignCount: number;
  createdAt: string;
  updatedAt: string;
}

/** `POST /email-marketing/templates` body. */
export interface CreateEmailTemplateRequestDTO {
  name: string;
  subject: string;
  html: string;
}

/** `PATCH /email-marketing/templates/:id` body. */
export type UpdateEmailTemplateRequestDTO =
  Partial<CreateEmailTemplateRequestDTO>;

/** `POST /email-marketing/templates/:id/test` 200. */
export interface EmailTestSendDTO {
  /** The signed-in user's e-mail, where the test went. */
  to: string;
}

/** Why the API refused a template's HTML (`EMAIL_TEMPLATE_HTML_REFUSED`,
 *  `details.reason`). */
export const EMAIL_TEMPLATE_HTML_REFUSALS = [
  /** Nested deeper than any e-mail needs. */
  "too_deep",
  /** More elements than any e-mail needs. */
  "too_many_elements",
] as const;
export type EmailTemplateHtmlRefusal =
  (typeof EMAIL_TEMPLATE_HTML_REFUSALS)[number];

export interface EmailTemplateHtmlRefusedDetails {
  reason: EmailTemplateHtmlRefusal;
}

/** The opt-out every campaign e-mail carries (Gmail/Yahoo bulk-sender rules,
 *  LGPD), beside the `List-Unsubscribe` headers. */
const unsubscribeFooter = (url: string): string =>
  `<div style="margin:24px 0 0;padding:16px 0 0;border-top:1px solid #e5e7eb;text-align:center;font-family:Arial,sans-serif;font-size:12px;line-height:18px;color:#6b7280">Não quer mais receber estes e-mails? <a href="${escapeHtml(url)}" style="color:#6b7280;text-decoration:underline">Descadastre-se</a></div>`;

/**
 * The HTML with the unsubscribe footer at the end of
 * the body (before `</body>`, or after everything in a piece of HTML).
 * `unsubscribeUrl` is the person's link (`#` in a preview or a test send).
 */
export function withUnsubscribeFooter(
  html: string,
  unsubscribeUrl: string,
): string {
  const footer = unsubscribeFooter(unsubscribeUrl);
  const end = html.search(/<\/body\s*>/i);
  return end >= 0
    ? html.slice(0, end) + footer + html.slice(end)
    : html + footer;
}

// ------------------------------------------------------------------
// Campaigns: a template sent to an audience of contacts, inside the
// connection's daily quota, now or at a scheduled time.
// ------------------------------------------------------------------

export const EMAIL_CAMPAIGN_STATUSES = [
  "DRAFT",
  "SCHEDULED",
  "SENDING",
  "PAUSED",
  "COMPLETED",
  "CANCELED",
] as const;
export type EmailCampaignStatus = (typeof EMAIL_CAMPAIGN_STATUSES)[number];

/** `SENDING`: claimed by the loop, the send in flight (or interrupted: the
 *  next round sends it again with the same idempotency key). */
export const EMAIL_RECIPIENT_STATUSES = [
  "QUEUED",
  "SENDING",
  "SENT",
  "DELIVERED",
  "BOUNCED",
  "COMPLAINED",
  "FAILED",
  "SUPPRESSED",
  "SKIPPED",
] as const;
export type EmailRecipientStatus = (typeof EMAIL_RECIPIENT_STATUSES)[number];

/** Why a recipient was `SKIPPED` (its `error`). */
export const EMAIL_SKIP_REASONS = [
  "contact_deleted",
  "no_email",
  "unsubscribed",
  /** The campaign was canceled before it was sent. */
  "canceled",
] as const;
export type EmailSkipReason = (typeof EMAIL_SKIP_REASONS)[number];

/** Why a campaign is `PAUSED`. */
export const EMAIL_CAMPAIGN_PAUSE_REASONS = [
  /** Somebody clicked "Pausar". */
  "user",
  /** The connection was removed. */
  "disconnected",
  /** MillionSend refused the key (401). */
  "connection_invalid",
  /** MillionSend refused to send for the account (403). */
  "connection_paused",
  /** The stored key does not open here. */
  "key_unreadable",
  /** The API's public URL is not one a mailbox can reach (https, not
   *  localhost): no e-mail goes without a working unsubscribe link. */
  "unsubscribe_link_unusable",
] as const;
export type EmailCampaignPauseReason =
  (typeof EMAIL_CAMPAIGN_PAUSE_REASONS)[number];

export const EMAIL_CAMPAIGN_LIMITS = {
  name: 120,
  /** Recipients of one campaign. */
  maxRecipients: 10_000,
  /** Contacts picked one by one. */
  maxContactIds: 1000,
  search: 100,
  maxTags: 50,
  /** Campaigns open at once (DRAFT, SCHEDULED, SENDING or PAUSED). */
  maxOpenCampaigns: 50,
} as const;

/** A schedule is at least 5 minutes and at most 90 days ahead. */
export const EMAIL_SCHEDULE_WINDOW = SCHEDULE_WINDOW;

/** What the campaign does when it is created. */
export const EMAIL_CAMPAIGN_ACTIONS = ["draft", "start", "schedule"] as const;
export type EmailCampaignAction = (typeof EMAIL_CAMPAIGN_ACTIONS)[number];

/** Who gets the campaign: contacts picked one by one, or every contact that
 *  matches a filter of the contacts list. Contacts without an e-mail are
 *  left out. */
export type EmailAudienceDTO =
  | { kind: "contacts"; contactIds: string[] }
  | {
      kind: "filter";
      search?: string;
      tagIds?: string[];
      tagMatch?: TagMatch;
      /** The e-mail campaigns of the account a contact was in or not, as in
       *  `ListContactsRequestDTO.campaigns` (up to
       *  `MAX_CONTACT_CAMPAIGN_FILTERS` ids in each list). */
      campaigns?: ContactCampaignFilterDTO;
    };

/** `POST /email-marketing/campaigns` body. */
export interface CreateEmailCampaignRequestDTO {
  name: string;
  templateId: string;
  audience: EmailAudienceDTO;
  action: EmailCampaignAction;
  /** ISO 8601 instant; only with `action: "schedule"`. */
  scheduledAt?: string;
}

/** `PATCH /email-marketing/campaigns/:id` body (a draft or a scheduled one). */
export interface UpdateEmailCampaignRequestDTO {
  name?: string;
  templateId?: string;
  audience?: EmailAudienceDTO;
}

/** `POST /email-marketing/campaigns/:id/schedule` body. */
export interface ScheduleEmailCampaignRequestDTO {
  scheduledAt: string;
}

export type EmailCampaignCountsDTO = Record<EmailRecipientStatus, number> & {
  total: number;
};

/** A share of two counts (0–1); `null` when the second is 0. */
export type EmailRate = number | null;

/** What the campaign's recipients did, from MillionSend's webhook. */
export interface EmailCampaignMetricsDTO {
  /** Recipients saved for it. */
  audience: number;
  sent: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  /** Marked as spam. */
  complained: number;
  failed: number;
  suppressed: number;
  unsubscribed: number;
  /** Not sent: no e-mail, unsubscribed, deleted, canceled. */
  skipped: number;
  rates: {
    /** Delivered ÷ sent. */
    delivered: EmailRate;
    /** Opened ÷ delivered. */
    opened: EmailRate;
    /** Clicked ÷ delivered: the main one. */
    clicked: EmailRate;
    /** Clicked ÷ opened ("de quem abriu"). */
    clickedOfOpened: EmailRate;
  };
  /** The last time a recipient changed (a send or an event). */
  lastActivityAt: string | null;
}

export interface EmailCampaignDTO {
  id: string;
  name: string;
  templateId: string;
  templateName: string;
  /** The template was deleted: the campaign keeps its own copy. */
  templateDeleted: boolean;
  /** Copied from the template when the campaign is scheduled or started;
   *  `null` while it is a draft. */
  subject: string | null;
  status: EmailCampaignStatus;
  pausedReason: EmailCampaignPauseReason | null;
  scheduledAt: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  counts: EmailCampaignCountsDTO;
  metrics: EmailCampaignMetricsDTO;
}

/** `GET /email-marketing/campaigns/:id` 200. */
export interface EmailCampaignDetailDTO extends EmailCampaignDTO {
  /** Days the rest takes at the connection's daily limit, sharing it with
   *  the other campaigns being sent; `null` when nothing is left. */
  estimatedDays: number | null;
  /** Other campaigns of the account being sent now. */
  sharingWith: number;
  /** Of a draft or a scheduled one: the variables some recipients have
   *  nothing for. */
  missingVariables: EmailMissingVariableDTO[];
}

/** `GET /email-marketing/quota` 200. Pingo's own count of the UTC day. */
export interface EmailQuotaDTO {
  connected: boolean;
  sentToday: number;
  dailyLimit: number;
  remaining: number;
  /** The next 00:00 UTC (21:00 in Brasília). */
  resetsAt: string;
  sendingCampaigns: number;
}

export interface EmailRecipientDTO {
  id: string;
  contactId: string;
  /** The contact's name now; `null` when it was deleted. */
  name: string | null;
  email: string;
  status: EmailRecipientStatus;
  /** Why it was skipped (`EmailSkipReason`), failed or was suppressed
   *  (MillionSend's name), or bounced (`bounce_permanent`…). */
  error: string | null;
  sentAt: string | null;
  deliveredAt: string | null;
  openedAt: string | null;
  clickedAt: string | null;
  /** The event the list is filtered by; `null` without that filter. */
  event: EmailRecipientEventDTO | null;
}

/** What happens to an e-mail, one row each time. */
export const EMAIL_RECIPIENT_EVENT_TYPES = [
  "SENT",
  "DELIVERED",
  "OPENED",
  "CLICKED",
  "BOUNCED",
  "COMPLAINED",
  "UNSUBSCRIBED",
] as const;
export type EmailRecipientEventType =
  (typeof EMAIL_RECIPIENT_EVENT_TYPES)[number];

/** Every time one thing happened to one e-mail. */
export interface EmailRecipientEventDTO {
  type: EmailRecipientEventType;
  count: number;
  firstAt: string;
  lastAt: string;
}

/** `GET /email-marketing/contacts/:id/emails` item: an e-mail a contact was
 *  sent, the newest first. */
export interface ContactEmailDTO {
  /** The recipient's id. */
  id: string;
  campaignId: string;
  campaignName: string;
  subject: string | null;
  /** The address it went to. */
  email: string;
  status: EmailRecipientStatus;
  error: string | null;
  sentAt: string | null;
  /** In the order they first happened. */
  events: EmailRecipientEventDTO[];
  /** The addresses clicked, the newest first. */
  links: string[];
}

/** The most e-mails of a contact one read gives. */
export const MAX_CONTACT_EMAILS = 50;

/** `GET /email-marketing/campaigns/:id/recipients` query, keyset by id. */
export interface ListEmailRecipientsRequestDTO {
  status?: EmailRecipientStatus;
  /** Only who this happened to. */
  event?: EmailRecipientEventType;
  /** A piece of the recipient's e-mail or of its contact's name, case
   *  ignored; up to `EMAIL_CAMPAIGN_LIMITS.search` characters. Combines with
   *  `status` and `event`. */
  search?: string;
  /** `nextCursor` of the previous page. */
  cursor?: string;
  /** 1 to 100; 50 when absent. */
  limit?: number;
}

/** `GET /email-marketing/campaigns/:id/recipients` 200. */
export interface EmailRecipientPageDTO {
  recipients: EmailRecipientDTO[];
  nextCursor: string | null;
}

/** `POST /email-marketing/campaigns/audience` body: what the audience gives. */
export interface PreviewEmailAudienceRequestDTO {
  audience: EmailAudienceDTO;
  /** The template it would send, for `missingVariables`. */
  templateId?: string;
}

export interface EmailAudiencePreviewDTO {
  /** Live contacts that match. */
  matched: number;
  withoutEmail: number;
  /** Unsubscribed from the account's campaigns. */
  unsubscribed: number;
  /** Who gets it. */
  recipients: number;
  /** Days it takes at the daily limit, sharing it with the campaigns being
   *  sent; `null` without a connection or recipients. */
  estimatedDays: number | null;
  /** The template's variables some recipients have nothing for; empty
   *  without `templateId`. */
  missingVariables: EmailMissingVariableDTO[];
}

/** `details` of a 409 `EMAIL_CAMPAIGN_INVALID_STATE`. */
export interface EmailCampaignInvalidStateDetails {
  status: EmailCampaignStatus;
}

/** `details` of a 422 `EMAIL_CAMPAIGN_SCHEDULE_INVALID`. */
export interface EmailScheduleInvalidDetails {
  reason: "too_soon" | "too_far";
}

/** `details` of a 422 `EMAIL_CAMPAIGN_AUDIENCE_TOO_LARGE`. */
export interface EmailCampaignLimitDetails {
  max: number;
}

export interface EmailAudienceTooLargeDetails {
  max: number;
}

/**
 * Days until a campaign with `own` e-mails left is sent, when the daily
 * limit is shared in turns with campaigns that have `others` left each: every
 * other campaign takes at most as many as this one before it ends.
 */
export function estimateSendDays(
  own: number,
  others: number[],
  dailyLimit: number,
): number | null {
  if (own <= 0 || dailyLimit <= 0) return null;
  const ahead = others.reduce((sum, left) => sum + Math.min(left, own), 0);
  return Math.ceil((own + ahead) / dailyLimit);
}
