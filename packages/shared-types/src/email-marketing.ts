// ------------------------------------------------------------------
// E-mail marketing — the account's MillionSend connection and its
// HTML templates.
// ------------------------------------------------------------------

import type { TagMatch } from "./contacts.js";

export const EMAIL_CONNECTION_STATUSES = ["ACTIVE", "INVALID", "PAUSED"] as const;

/** `INVALID`: MillionSend refused the key at the last check. `PAUSED`:
 *  MillionSend refused to send for the account (`pausedReason`); a test of
 *  the connection makes it ACTIVE again. */
export type EmailConnectionStatus = (typeof EMAIL_CONNECTION_STATUSES)[number];

/** Sends a day when MillionSend does not say its plan's limit. */
export const DEFAULT_EMAIL_DAILY_LIMIT = 100;

export const EMAIL_TEMPLATE_LIMITS = {
  name: 120,
  subject: 200,
  preheader: 200,
  ctaUrl: 2000,
  /** Of the HTML, in UTF-8 bytes. */
  htmlBytes: 512 * 1024,
} as const;

/** What a template may say as `{{name}}`. */
export const EMAIL_TEMPLATE_VARIABLES = [
  "nome",
  "primeiro_nome",
  "email",
  "cta_url",
  /** The person's unsubscribe link. A template without it gets a footer
   *  with the link. */
  "descadastro",
] as const;

/** The variables a link (`href`, `src`…) may start with: the renderer gives
 *  each an http(s) URL. */
export const EMAIL_URL_VARIABLES = ["cta_url", "descadastro"] as const;

export type EmailTemplateVariable = (typeof EMAIL_TEMPLATE_VARIABLES)[number];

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
  dailyLimit: number;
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
}

/** `POST /email-marketing/connection/test` 200. */
export interface EmailConnectionCheckDTO {
  ok: true;
  domain: string;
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

export interface EmailTemplateDTO {
  id: string;
  name: string;
  subject: string;
  preheader: string | null;
  ctaUrl: string;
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
  preheader?: string | null;
  ctaUrl: string;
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
  /** A variable in a link or a source that does not start with `{{cta_url}}`. */
  "variable_in_url",
  /** A variable in an attribute without quotes. */
  "variable_unquoted",
  /** A variable in CSS (a `<style>` or a `style` attribute). */
  "variable_in_style",
  /** A variable in a conditional comment (`<!--[if mso]>`), which Outlook
   *  reads as markup that nothing here parses. */
  "variable_in_comment",
] as const;
export type EmailTemplateHtmlRefusal =
  (typeof EMAIL_TEMPLATE_HTML_REFUSALS)[number];

export interface EmailTemplateHtmlRefusedDetails {
  reason: EmailTemplateHtmlRefusal;
}

/** Attributes whose value a mail client or a browser follows as a URL. */
export const EMAIL_URL_ATTRIBUTES = [
  "href",
  "src",
  "srcset",
  "action",
  "formaction",
  "background",
  "poster",
  "cite",
  "longdesc",
  "lowsrc",
  "dynsrc",
  "data",
  "ping",
  "xlink:href",
] as const;

/** Who an e-mail is rendered for. */
export interface EmailRecipientSample {
  name: string;
  email: string;
}

export interface RenderableEmailTemplate {
  subject: string;
  preheader: string | null;
  ctaUrl: string;
  html: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
}

const VARIABLE = /\{\{\s*([a-z_]+)\s*\}\}/g;

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);

/** The button's link with Pingo's UTM: the rest of its query stays. */
export function withEmailUtm(url: string, campaign: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("utm_source", "pingo");
    parsed.searchParams.set("utm_medium", "email");
    parsed.searchParams.set("utm_campaign", campaign);
    return parsed.toString();
  } catch {
    return url;
  }
}

const KNOWN_VARIABLES: ReadonlySet<string> = new Set(EMAIL_TEMPLATE_VARIABLES);

/** The value of a variable the renderer knows; `undefined` for any other
 *  name, `constructor` and `__proto__` included (never a lookup on the
 *  object's prototype). */
const valueOf = (
  values: Record<EmailTemplateVariable, string>,
  name: string,
): string | undefined =>
  KNOWN_VARIABLES.has(name) &&
  Object.prototype.hasOwnProperty.call(values, name)
    ? values[name as EmailTemplateVariable]
    : undefined;

const fill = (
  text: string,
  values: Record<EmailTemplateVariable, string>,
  escape: (value: string) => string,
): string =>
  text.replace(VARIABLE, (match, name: string) => {
    const value = valueOf(values, name);
    return value === undefined ? match : escape(value);
  });

/** A quoted attribute, or a variable anywhere else. */
const ATTRIBUTE_OR_VARIABLE =
  /(\s)([a-zA-Z_:][-a-zA-Z0-9_:.]*)(\s*=\s*)("[^"]*"|'[^']*')|\{\{\s*([a-z_]+)\s*\}\}/g;

const URL_ATTRIBUTE_SET: ReadonlySet<string> = new Set(EMAIL_URL_ATTRIBUTES);

const ENTITY = /&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos|#39);?/gi;
const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

const decodeEntities = (value: string): string =>
  value.replace(ENTITY, (_match, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith("#x")) {
      return String.fromCodePoint(Number.parseInt(lower.slice(2), 16) || 0xfffd);
    }
    if (lower.startsWith("#")) {
      return String.fromCodePoint(Number.parseInt(lower.slice(1), 10) || 0xfffd);
    }
    return NAMED[lower] ?? "";
  });

/** A link a filled variable may give: http(s), mailto, tel, or an anchor. */
export function isSafeRenderedUrl(value: string): boolean {
  // eslint-disable-next-line no-control-regex -- browsers ignore them in a scheme
  const compact = decodeEntities(value).replace(/[\u0000-\u0020\u007f-\u009f]/g, "");
  if (compact.startsWith("#")) return true;
  return /^(https?|mailto|tel):/i.test(compact);
}

/**
 * The HTML with its variables filled, HTML-escaped. A URL attribute whose
 * value had a variable is checked once filled: anything but http(s), mailto,
 * tel or an anchor becomes `#` (the API also refuses such a template when it
 * is saved; this is the second lock).
 */
function fillHtml(
  html: string,
  values: Record<EmailTemplateVariable, string>,
): string {
  return html.replace(
    ATTRIBUTE_OR_VARIABLE,
    (
      match,
      space: string | undefined,
      name: string | undefined,
      equals: string | undefined,
      quoted: string | undefined,
      variable: string | undefined,
    ) => {
      if (variable !== undefined) {
        const value = valueOf(values, variable);
        return value === undefined ? match : escapeHtml(value);
      }
      const quote = (quoted as string)[0] as string;
      const raw = (quoted as string).slice(1, -1);
      const filled = fill(raw, values, escapeHtml);
      if (filled === raw) return match;
      const safe =
        !URL_ATTRIBUTE_SET.has((name as string).toLowerCase()) ||
        isSafeRenderedUrl(filled);
      return `${space}${name}${equals}${quote}${safe ? filled : "#"}${quote}`;
    },
  );
}

/** Invisible in the body; the inbox shows it beside the subject. */
const preheaderBlock = (text: string): string =>
  `<div style="display:none;max-height:0;max-width:0;overflow:hidden;mso-hide:all;opacity:0;color:transparent;font-size:1px;line-height:1px">${text}</div>`;

/** Control characters and the marks that reorder text (bidi): a contact's
 *  name may carry them, and the subject is a header. */
// eslint-disable-next-line no-control-regex -- removing them is the point
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

/** A contact's value as text of one line: no control or bidi characters, no
 *  run of blanks. */
export function cleanContactValue(value: string): string {
  return value.replace(INVISIBLE, " ").replace(/\s+/g, " ").trim();
}

/** Where a template has no `{{descadastro}}`: the link, at the end. */
const unsubscribeFooter = (url: string): string =>
  `<div style="margin:24px 0 0;padding:16px 0 0;border-top:1px solid #e5e7eb;text-align:center;font-family:Arial,sans-serif;font-size:12px;line-height:18px;color:#6b7280">Não quer mais receber estes e-mails? <a href="${escapeHtml(url)}" style="color:#6b7280;text-decoration:underline">Descadastre-se</a></div>`;

const HAS_UNSUBSCRIBE = /\{\{\s*descadastro\s*\}\}/;

export interface RenderEmailOptions {
  /** The person's unsubscribe link (`#` in a preview or a test send). With
   *  it, a template without `{{descadastro}}` gets a footer with the link. */
  unsubscribeUrl?: string;
}

/**
 * The e-mail one person gets: the variables of the subject, the preheader and
 * the HTML filled in (HTML-escaped in the HTML; an unknown `{{x}}` stays as
 * it is), and the preheader as the first, hidden, element of the body.
 * `campaign` is the `utm_campaign` of `{{cta_url}}`. The contact's name and
 * e-mail are read as one line of text (`cleanContactValue`).
 */
export function renderEmailTemplate(
  template: RenderableEmailTemplate,
  recipient: EmailRecipientSample,
  campaign: string,
  options: RenderEmailOptions = {},
): RenderedEmail {
  const name = cleanContactValue(recipient.name);
  const unsubscribeUrl = options.unsubscribeUrl ?? "#";
  const values: Record<EmailTemplateVariable, string> = {
    nome: name,
    primeiro_nome: name.split(" ")[0] ?? "",
    email: cleanContactValue(recipient.email),
    cta_url: withEmailUtm(template.ctaUrl, campaign),
    descadastro: unsubscribeUrl,
  };
  const plain = (value: string) => value;
  let html = fillHtml(template.html, values);
  if (options.unsubscribeUrl !== undefined && !HAS_UNSUBSCRIBE.test(template.html)) {
    const footer = unsubscribeFooter(unsubscribeUrl);
    const end = html.search(/<\/body\s*>/i);
    html = end >= 0 ? html.slice(0, end) + footer + html.slice(end) : html + footer;
  }
  const preheader = template.preheader
    ? fill(template.preheader, values, plain).trim()
    : "";
  if (preheader) {
    const block = preheaderBlock(escapeHtml(preheader));
    const body = /<body\b[^>]*>/i.exec(html);
    html = body
      ? html.slice(0, body.index + body[0].length) +
        block +
        html.slice(body.index + body[0].length)
      : block + html;
  }
  return {
    subject: cleanContactValue(fill(template.subject, values, plain)),
    html,
  };
}

// ------------------------------------------------------------------
// Campaigns: a template sent to an audience of contacts, inside the
// connection's daily quota, now or at a scheduled time. The variations of an
// A/B/C/D test are campaigns that share `abTest.id` and never a contact.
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

export const EMAIL_AB_LABELS = ["A", "B", "C", "D"] as const;
export type EmailAbLabel = (typeof EMAIL_AB_LABELS)[number];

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
  abTestName: 120,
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
export const EMAIL_SCHEDULE_WINDOW = { minMinutes: 5, maxDays: 90 } as const;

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
    };

/** A variation of an existing test, or of a new one with this name. */
export type EmailAbTestChoiceDTO = { id: string } | { name: string };

/** `POST /email-marketing/campaigns` body. */
export interface CreateEmailCampaignRequestDTO {
  name: string;
  templateId: string;
  audience: EmailAudienceDTO;
  abTest?: EmailAbTestChoiceDTO | null;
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

/** The A/B comparison picks the best click rate only when every variation
 *  has at least this many delivered: below it, it is noise. */
export const EMAIL_AB_MIN_DELIVERED = 100;

export interface EmailAbTestRefDTO {
  id: string;
  name: string;
  label: EmailAbLabel;
}

/** One variation of the campaign's test, for the comparison. */
export interface EmailAbComparisonRowDTO {
  campaignId: string;
  name: string;
  label: EmailAbLabel;
  status: EmailCampaignStatus;
  metrics: EmailCampaignMetricsDTO;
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
  preheader: string | null;
  ctaUrl: string | null;
  abTest: EmailAbTestRefDTO | null;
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
  /** Every variation of its test, this one included, by letter; empty when
   *  it is not a variation. */
  abComparison: EmailAbComparisonRowDTO[];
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
}

/** The recipients filter beside the statuses: who opened, who clicked. */
export const EMAIL_RECIPIENT_ENGAGEMENTS = ["opened", "clicked"] as const;
export type EmailRecipientEngagement =
  (typeof EMAIL_RECIPIENT_ENGAGEMENTS)[number];

/** `GET /email-marketing/campaigns/:id/recipients` 200. */
export interface EmailRecipientPageDTO {
  recipients: EmailRecipientDTO[];
  nextCursor: string | null;
}

/** `POST /email-marketing/campaigns/audience` body: what the audience gives. */
export interface PreviewEmailAudienceRequestDTO {
  audience: EmailAudienceDTO;
  /** The test the campaign is a variation of. */
  abTestId?: string;
  /** The campaign being edited, left out of the test's other variations. */
  campaignId?: string;
}

export interface EmailAudiencePreviewDTO {
  /** Live contacts that match. */
  matched: number;
  withoutEmail: number;
  /** Unsubscribed from the account's campaigns. */
  unsubscribed: number;
  /** Already in another variation of the test. */
  inOtherVariation: number;
  /** Who gets it. */
  recipients: number;
  /** Days it takes at the daily limit, sharing it with the campaigns being
   *  sent; `null` without a connection or recipients. */
  estimatedDays: number | null;
}

export interface EmailAbVariationDTO {
  campaignId: string;
  name: string;
  label: EmailAbLabel;
  status: EmailCampaignStatus;
  recipients: number;
}

/** `GET /email-marketing/ab-tests` item. */
export interface EmailAbTestDTO {
  id: string;
  name: string;
  variations: EmailAbVariationDTO[];
}

/** `PATCH /email-marketing/ab-tests/:id` body. */
export interface RenameEmailAbTestRequestDTO {
  name: string;
}

/** `POST /email-marketing/ab-tests/:id/split` body: the audience divided
 *  evenly among the test's draft variations. */
export interface SplitEmailAbTestRequestDTO {
  audience: EmailAudienceDTO;
}

/** `POST /email-marketing/ab-tests/:id/split` 200. */
export interface EmailAbSplitDTO {
  variations: { campaignId: string; label: EmailAbLabel; recipients: number }[];
  /** Left out: already in a variation that is no longer a draft. */
  inOtherVariation: number;
  withoutEmail: number;
}

/** `POST /email-marketing/ab-tests/:id/taken` body. */
export interface EmailAbTakenRequestDTO {
  contactIds: string[];
  /** The campaign being edited: its own contacts are not "taken". */
  campaignId?: string;
}

/** `POST /email-marketing/ab-tests/:id/taken` 200. */
export interface EmailAbTakenDTO {
  taken: { contactId: string; label: EmailAbLabel }[];
}

/** `details` of a 409 `EMAIL_CAMPAIGN_INVALID_STATE`. */
export interface EmailCampaignInvalidStateDetails {
  status: EmailCampaignStatus;
}

/** `details` of a 422 `EMAIL_CAMPAIGN_SCHEDULE_INVALID`. */
export interface EmailScheduleInvalidDetails {
  reason: "too_soon" | "too_far";
}

/** `details` of a 409 `EMAIL_AB_CONTACT_CONFLICT`. */
export interface EmailAbConflictDetails {
  conflicting: number;
}

/** `details` of a 409 `EMAIL_AB_SCHEDULE_MISMATCH`. */
export interface EmailAbScheduleMismatchDetails {
  scheduledAt: string;
}

/** `details` of a 422 `EMAIL_CAMPAIGN_AUDIENCE_TOO_LARGE`. */
export interface EmailCampaignLimitDetails {
  max: number;
}

export interface EmailAudienceTooLargeDetails {
  max: number;
}

/** The `utm_campaign` of a campaign's button: its name in lower case, no
 *  accents, words joined by `-` (`Convite Clínicas` → `convite-clinicas`). */
export function emailCampaignSlug(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64)
    .replace(/-+$/g, "");
  return slug || "campanha";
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
