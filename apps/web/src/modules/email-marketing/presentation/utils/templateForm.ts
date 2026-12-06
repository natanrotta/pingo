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
import { htmlBytes } from "@/modules/email-marketing/presentation/utils/htmlUpload";

export interface TemplateDraft {
  name: string;
  subject: string;
  preheader: string;
  ctaUrl: string;
  html: string;
}

export type TemplateField = keyof TemplateDraft;

/** An i18n key of `emailMarketing` per field. */
export type TemplateErrors = Partial<Record<TemplateField, string>>;

export const EMPTY_TEMPLATE: TemplateDraft = {
  name: "",
  subject: "",
  preheader: "",
  ctaUrl: "",
  html: "",
};

export const draftOf = (template: EmailTemplate): TemplateDraft => ({
  name: template.name,
  subject: template.subject,
  preheader: template.preheader ?? "",
  ctaUrl: template.ctaUrl,
  html: template.html,
});

const isHttpUrl = (value: string) => {
  try {
    const { protocol } = new URL(value);
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
};

/** What the editor can tell before saving (the API checks it again). */
export function validateTemplate(draft: TemplateDraft): TemplateErrors {
  const errors: TemplateErrors = {};
  if (!draft.name.trim()) errors.name = "editor.errors.required";
  if (!draft.subject.trim()) errors.subject = "editor.errors.required";
  if (!isHttpUrl(draft.ctaUrl.trim())) errors.ctaUrl = "editor.errors.ctaUrl";
  if (!draft.html.trim()) errors.html = "editor.errors.required";
  else if (htmlBytes(draft.html) > EMAIL_TEMPLATE_LIMITS.htmlBytes) {
    errors.html = "editor.errors.htmlTooBig";
  }
  return errors;
}

/** The body the API takes: trimmed, a blank preheader is none. */
export const templateInput = (draft: TemplateDraft): CreateEmailTemplateInput => ({
  name: draft.name.trim(),
  subject: draft.subject.trim(),
  preheader: draft.preheader.trim() || null,
  ctaUrl: draft.ctaUrl.trim(),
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
