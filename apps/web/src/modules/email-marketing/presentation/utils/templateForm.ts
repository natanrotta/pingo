import {
  EMAIL_TEMPLATE_HTML_REFUSALS,
  EMAIL_TEMPLATE_LIMITS,
  emailTemplateRefusal,
  ErrorCodes,
  type EmailTemplateHtmlRefusal,
  type EmailTemplateVariableRefusedDetails,
} from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import type {
  CreateEmailTemplateInput,
  EmailTemplate,
  UpdateEmailTemplateInput,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { formatHtml } from "@/modules/email-marketing/presentation/utils/htmlFormat";
import { htmlBytes } from "@/modules/email-marketing/presentation/utils/htmlUpload";

export interface TemplateDraft {
  name: string;
  subject: string;
  html: string;
}

export type TemplateField = keyof TemplateDraft;

/** An i18n key of `emailMarketing`, with what its text names. */
export interface TemplateError {
  key: string;
  values?: { variables: string };
}
export type TemplateErrors = Partial<Record<TemplateField, TemplateError>>;

export const EMPTY_TEMPLATE: TemplateDraft = {
  name: "",
  subject: "",
  html: "",
};

/** The template as the editor shows it: its HTML formatted to be read. */
export const draftOf = (template: EmailTemplate): TemplateDraft => ({
  name: template.name,
  subject: template.subject,
  html: formatHtml(template.html),
});

const variableErrors = ({
  field,
  reason,
  variables,
}: EmailTemplateVariableRefusedDetails): TemplateErrors => ({
  [field]: {
    key: `editor.errors.variables.${reason}`,
    values: { variables: variables.join(", ") },
  },
});

/** Without what the API takes out before it reads the variables. */
const withoutHidden = (html: string): string =>
  html.replace(/<!--[\s\S]*?(?:-->|$)|<script\b[\s\S]*?(?:<\/script\s*>|$)/gi, "");

/** What the editor can tell before saving (the API checks it again). A text
 *  not changed since `saved` may keep a `{{x}}` older than the variables. */
export function validateTemplate(
  draft: TemplateDraft,
  saved: TemplateDraft = EMPTY_TEMPLATE,
): TemplateErrors {
  const { subject, html } = changedInput(draft, saved);
  const refusal = emailTemplateRefusal({
    subject,
    html: html === undefined ? undefined : withoutHidden(html),
  });
  const errors: TemplateErrors = refusal ? variableErrors(refusal) : {};
  const required = { key: "editor.errors.required" };
  if (!draft.name.trim()) errors.name = required;
  if (!draft.subject.trim()) errors.subject = required;
  if (!draft.html.trim()) errors.html = required;
  else if (htmlBytes(draft.html) > EMAIL_TEMPLATE_LIMITS.htmlBytes) {
    errors.html = { key: "editor.errors.htmlTooBig" };
  }
  return errors;
}

/** The body the API takes: the name and the subject trimmed, the HTML as it is. */
export const templateInput = (draft: TemplateDraft): CreateEmailTemplateInput => ({
  name: draft.name.trim(),
  subject: draft.subject.trim(),
  html: draft.html,
});

/** Only what changed since `saved`: what an edit sends. */
export function changedInput(
  draft: TemplateDraft,
  saved: TemplateDraft,
): UpdateEmailTemplateInput {
  const input = templateInput(draft);
  return {
    ...(draft.name === saved.name ? {} : { name: input.name }),
    ...(draft.subject === saved.subject ? {} : { subject: input.subject }),
    ...(draft.html === saved.html ? {} : { html: input.html }),
  };
}

export const isSameDraft = (a: TemplateDraft, b: TemplateDraft) =>
  (Object.keys(a) as TemplateField[]).every((field) => a[field] === b[field]);

/** What the API refused, on its field, or `null` when the refusal is not
 *  about the subject or the HTML (a toast says it). */
export function templateFailure(error: unknown): TemplateErrors | null {
  if (!(error instanceof AppError)) return null;
  if (error.code === ErrorCodes.EMAIL_TEMPLATE_VARIABLE_REFUSED) {
    return variableErrors(error.details as EmailTemplateVariableRefusedDetails);
  }
  if (error.code !== ErrorCodes.EMAIL_TEMPLATE_HTML_REFUSED) return null;
  const reason = (error.details as { reason?: unknown } | undefined)?.reason;
  const known = EMAIL_TEMPLATE_HTML_REFUSALS.includes(reason as EmailTemplateHtmlRefusal);
  return { html: { key: `editor.errors.refused.${known ? String(reason) : "other"}` } };
}

/** Filters templates by name or subject. */
export function searchTemplates(templates: EmailTemplate[], search: string) {
  const term = search.trim().toLocaleLowerCase();
  if (!term) return templates;
  return templates.filter(
    (template) =>
      template.name.toLocaleLowerCase().includes(term) ||
      template.subject.toLocaleLowerCase().includes(term),
  );
}
