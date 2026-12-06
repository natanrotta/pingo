// ------------------------------------------------------------------
// E-mail marketing — the account's MillionSend connection and its
// HTML templates.
// ------------------------------------------------------------------

export const EMAIL_CONNECTION_STATUSES = ["ACTIVE", "INVALID"] as const;

/** `INVALID`: MillionSend refused the key at the last check. */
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
] as const;

export type EmailTemplateVariable = (typeof EMAIL_TEMPLATE_VARIABLES)[number];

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
  createdAt: string;
  updatedAt: string;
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

/**
 * The e-mail one person gets: the variables of the subject, the preheader and
 * the HTML filled in (HTML-escaped in the HTML; an unknown `{{x}}` stays as
 * it is), and the preheader as the first, hidden, element of the body.
 * `campaign` is the `utm_campaign` of `{{cta_url}}`.
 */
export function renderEmailTemplate(
  template: RenderableEmailTemplate,
  recipient: EmailRecipientSample,
  campaign: string,
): RenderedEmail {
  const name = recipient.name.trim();
  const values: Record<EmailTemplateVariable, string> = {
    nome: name,
    primeiro_nome: name.split(/\s+/)[0] ?? "",
    email: recipient.email,
    cta_url: withEmailUtm(template.ctaUrl, campaign),
  };
  const plain = (value: string) => value;
  let html = fillHtml(template.html, values);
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
  return { subject: fill(template.subject, values, plain), html };
}
