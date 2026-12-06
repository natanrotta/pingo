import {
  EMAIL_TEMPLATE_HTML_REFUSALS,
  EMAIL_TEMPLATE_LIMITS,
  ErrorCodes,
  type EmailTemplateHtmlRefusal,
} from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import type {
  CreateEmailTemplateInput,
  EmailTemplate,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";
import { formatHtml } from "@/modules/email-marketing/presentation/utils/htmlFormat";
import { htmlBytes } from "@/modules/email-marketing/presentation/utils/htmlUpload";

export interface TemplateDraft {
  name: string;
  subject: string;
  html: string;
}

export type TemplateField = keyof TemplateDraft;

/** An i18n key of `emailMarketing` per field. */
export type TemplateErrors = Partial<Record<TemplateField, string>>;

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

/** What the editor can tell before saving (the API checks it again). */
export function validateTemplate(draft: TemplateDraft): TemplateErrors {
  const errors: TemplateErrors = {};
  if (!draft.name.trim()) errors.name = "editor.errors.required";
  if (!draft.subject.trim()) errors.subject = "editor.errors.required";
  if (!draft.html.trim()) errors.html = "editor.errors.required";
  else if (htmlBytes(draft.html) > EMAIL_TEMPLATE_LIMITS.htmlBytes) {
    errors.html = "editor.errors.htmlTooBig";
  }
  return errors;
}

/** The body the API takes: the name and the subject trimmed, the HTML as it is. */
export const templateInput = (draft: TemplateDraft): CreateEmailTemplateInput => ({
  name: draft.name.trim(),
  subject: draft.subject.trim(),
  html: draft.html,
});

export const isSameDraft = (a: TemplateDraft, b: TemplateDraft) =>
  (Object.keys(a) as TemplateField[]).every((field) => a[field] === b[field]);

/** The i18n key of the HTML's field for a template the API refused, or `null`
 *  when the refusal is not about the HTML (a toast says it). */
export function templateFailure(error: unknown): string | null {
  if (
    !(error instanceof AppError) ||
    error.code !== ErrorCodes.EMAIL_TEMPLATE_HTML_REFUSED
  ) {
    return null;
  }
  const reason = (error.details as { reason?: unknown } | undefined)?.reason;
  return EMAIL_TEMPLATE_HTML_REFUSALS.includes(reason as EmailTemplateHtmlRefusal)
    ? `editor.errors.refused.${reason as EmailTemplateHtmlRefusal}`
    : "editor.errors.refused.other";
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
