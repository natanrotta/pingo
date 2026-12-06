import type { EmailTemplate } from "../entity/email-template.entity";

export interface EmailTemplateData {
  name: string;
  subject: string;
  preheader: string | null;
  ctaUrl: string;
  html: string;
}

/** Live templates only: a deleted one is never read again. */
export interface IEmailTemplatesRepository {
  /** The most recently edited first. */
  list(accountId: string): Promise<EmailTemplate[]>;
  findById(accountId: string, id: string): Promise<EmailTemplate | null>;
  create(accountId: string, data: EmailTemplateData): Promise<EmailTemplate>;
  update(
    accountId: string,
    id: string,
    changes: Partial<EmailTemplateData>,
  ): Promise<EmailTemplate | null>;
  softDelete(accountId: string, id: string): Promise<boolean>;
}
