// ------------------------------------------------------------------
// The contact's data inside an e-mail template: `{{contato.nome}}`, with an
// optional fallback, `{{contato.primeiro_nome | "cliente"}}`. The API sends
// and the dashboard previews with these same functions.
// ------------------------------------------------------------------

export const EMAIL_VARIABLES = [
  "contato.nome",
  "contato.primeiro_nome",
  "contato.email",
  "contato.telefone",
] as const;
export type EmailVariable = (typeof EMAIL_VARIABLES)[number];

/** Who the e-mail goes to. The phone is in E.164 (`+5511999990000`). */
export interface EmailVariableContact {
  name: string | null;
  email: string | null;
  phone: string | null;
}

/** A variable of a template and how many recipients have nothing for it. */
export interface EmailMissingVariableDTO {
  variable: EmailVariable;
  count: number;
  /** Every place that uses it has a fallback; without one, it is blank. */
  hasFallback: boolean;
}

/** Why the API refused a template's text (`EMAIL_TEMPLATE_VARIABLE_REFUSED`). */
export interface EmailTemplateVariableRefusedDetails {
  field: "subject" | "html";
  /** `blank_subject`: only variables, and none has a fallback. */
  reason: "unknown" | "blank_subject";
  /** The unknown ones, or the pieces that do not close, as written. */
  variables: string[];
}

const BLANK = String.raw`(?:\s|&nbsp;){0,100}`;
const QUOTE = `(?:["'“”]|&quot;|&#39;)`;

/** Every length is bounded, so a text full of `{{` costs no more than its
 *  size. An attribute writes the quotes as `&quot;`. */
const tokens = () =>
  new RegExp(
    String.raw`\{\{${BLANK}([\p{L}\p{N}._-]{1,60})${BLANK}(?:\|${BLANK}${QUOTE}([^"“”{}<>]{0,200}?)${QUOTE}${BLANK})?\}\}`,
    "gu",
  );

const isVariable = (name: string): name is EmailVariable =>
  (EMAIL_VARIABLES as readonly string[]).includes(name);

/** One line, with no control character and no mark that reorders text: a
 *  contact's name also goes in the subject, which is a header. */
const plain = (value: string): string =>
  value
    // eslint-disable-next-line no-control-regex -- taking them out is the point
    .replace(
      /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,
      " ",
    )
    // Half of a character: a URL cannot be made of it.
    .replace(/\p{Cs}/gu, "")
    .replace(/\s+/g, " ")
    .trim();

/** What the contact has for a variable; "" when nothing. A name with no
 *  letter is the number the channel gave, not a name. */
export function emailVariableValue(
  variable: EmailVariable,
  contact: EmailVariableContact,
): string {
  const name = plain(contact.name ?? "");
  switch (variable) {
    case "contato.nome":
      return /\p{L}/u.test(name) ? name : "";
    case "contato.primeiro_nome":
      return /\p{L}/u.test(name) ? (name.split(" ")[0] ?? "") : "";
    case "contato.email":
      return plain(contact.email ?? "");
    case "contato.telefone":
      return plain(contact.phone ?? "");
  }
}

/** The variables of a text, each once, and whether all its uses have a
 *  fallback. */
function usesOf(...texts: string[]): Map<EmailVariable, boolean> {
  const uses = new Map<EmailVariable, boolean>();
  for (const text of texts) {
    for (const [, name = "", fallback] of text.matchAll(tokens())) {
      if (!isVariable(name)) continue;
      uses.set(name, (uses.get(name) ?? true) && Boolean(fallback?.trim()));
    }
  }
  return uses;
}

export const emailVariablesOf = (template: {
  subject: string;
  html: string;
}): EmailVariable[] => {
  const uses = usesOf(template.subject, template.html);
  return EMAIL_VARIABLES.filter((variable) => uses.has(variable));
};

/** What of a text is not a variable Pingo knows: the names, and the `{{`
 *  that do not read as one. At most five. */
export function emailVariableProblems(text: string): string[] {
  if (!text.includes("{{")) return [];
  const problems = new Set<string>();
  const rest = text.replace(tokens(), (_token, name: string) => {
    if (!isVariable(name)) problems.add(name);
    return " ";
  });
  for (const [piece] of rest.matchAll(/\{\{[^{}<]{0,40}\}{0,2}/g)) {
    problems.add(piece.trim());
  }
  return [...problems].slice(0, 5);
}

/** What the template's subject and HTML cannot be saved with, or null. */
export function emailTemplateRefusal(template: {
  subject?: string | undefined;
  html?: string | undefined;
}): EmailTemplateVariableRefusedDetails | null {
  for (const field of ["subject", "html"] as const) {
    const variables = emailVariableProblems(template[field] ?? "");
    if (variables.length > 0) return { field, reason: "unknown", variables };
  }
  const { subject } = template;
  const nobody = { name: null, email: null, phone: null };
  if (subject?.trim() && !renderEmailSubject(subject, nobody)) {
    return {
      field: "subject",
      reason: "blank_subject",
      variables: [...usesOf(subject).keys()],
    };
  }
  return null;
}

/** `write` puts the contact's value where the variable is, and `writeFallback`
 *  the template's own text; one Pingo does not know (a template older than the
 *  variables) stays as it is. */
const fill = (
  text: string,
  contact: EmailVariableContact,
  write: (value: string) => string,
  writeFallback = (fallback: string) => fallback,
): string =>
  text.replace(tokens(), (token, name: string, fallback?: string) => {
    if (!isVariable(name)) return token;
    const value = emailVariableValue(name, contact);
    return value ? write(value) : writeFallback((fallback ?? "").trim());
  });

export const renderEmailSubject = (
  subject: string,
  contact: EmailVariableContact,
): string =>
  subject.includes("{{")
    ? plain(fill(subject, contact, (value) => value))
    : subject;

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);

/** The text of an attribute, as the sanitizer writes it. */
const unescapeHtml = (value: string): string =>
  value
    .replace(/&nbsp;/g, " ")
    .replace(
      /&(?:lt|gt|quot|#39|amp);/g,
      (entity) =>
        Object.keys(HTML_ESCAPES).find(
          (char) => HTML_ESCAPES[char] === entity,
        ) ?? entity,
    );

/** `mailto:` and `tel:` read `@` and `+` as they are. */
const encodeUrl = (value: string, url: string): string => {
  const encoded = encodeURIComponent(value);
  return /^\s*(?:mailto|tel):/i.test(url)
    ? encoded.replace(/%40/g, "@").replace(/%2B/g, "+")
    : encoded.replace(/'/g, "%27");
};

const URL_ATTRIBUTE = /^(?:href|src|srcset|background|poster|cite|action)$/i;

/** A tag with its attributes, as the sanitizer writes them (double quotes). */
const TAG = /<[^<>"]*(?:"[^"]*"[^<>"]*)*>/g;
/** A name starts where the last one ended: tried from every letter of a long
 *  one, a small template would hold the process for minutes. */
const ATTRIBUTE = /(?<![^\s"'<>/=])([^\s"'<>/=]+)="([^"]*)"/g;

const fillTag = (tag: string, contact: EmailVariableContact): string =>
  tag.includes("{{")
    ? tag.replace(ATTRIBUTE, (_attribute, name: string, value: string) => {
        // The fallback too: `javascript:` in it was no address when saved.
        const filled = URL_ATTRIBUTE.test(name)
          ? fill(
              value,
              contact,
              (data) => encodeUrl(data, value),
              (fallback) => encodeUrl(unescapeHtml(fallback), value),
            )
          : fill(value, contact, escapeHtml);
        return `${name}="${filled}"`;
      })
    : tag;

/** The HTML with the contact's data: escaped in the text, and encoded in the
 *  address of a link or an image. */
export function renderEmailHtml(
  html: string,
  contact: EmailVariableContact,
): string {
  if (!html.includes("{{")) return html;
  // One pass: a value that looks like a variable is never filled again.
  let rendered = "";
  let end = 0;
  for (const match of html.matchAll(TAG)) {
    rendered +=
      fill(html.slice(end, match.index), contact, escapeHtml) +
      fillTag(match[0], contact);
    end = match.index + match[0].length;
  }
  return rendered + fill(html.slice(end), contact, escapeHtml);
}

/** For how many of `contacts` each variable of the template is empty. */
export function missingEmailVariables(
  template: { subject: string; html: string },
  contacts: readonly EmailVariableContact[],
): EmailMissingVariableDTO[] {
  const uses = usesOf(template.subject, template.html);
  return EMAIL_VARIABLES.flatMap((variable) => {
    const hasFallback = uses.get(variable);
    if (hasFallback === undefined) return [];
    const count = contacts.filter(
      (contact) => !emailVariableValue(variable, contact),
    ).length;
    return count > 0 ? [{ variable, count, hasFallback }] : [];
  });
}
