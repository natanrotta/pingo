import { EMAIL_CAMPAIGN_LIMITS } from "@pingo/shared-types";
import type { EmailAudience } from "@modules/email-marketing/application/dto/email-campaign.dto";
import type { EmailCampaignCopy } from "@modules/email-marketing/domain/entity/email-campaign.entity";
import type { EmailTemplate } from "@modules/email-marketing/domain/entity/email-template.entity";
import type {
  AudienceContact,
  AudienceSelection,
  IEmailAudience,
} from "@modules/email-marketing/domain/provider/email-audience.interface";
import type { RecipientData } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import { emailAudienceTooLarge } from "./email-errors";

export interface ResolvedAudience {
  /** Who gets it: a live contact with an e-mail, not unsubscribed. */
  recipients: RecipientData[];
  /** The same, with what a template may say of them. */
  contacts: AudienceContact[];
  matched: number;
  withoutEmail: number;
  unsubscribed: number;
}

export const selectionOf = (audience: EmailAudience): AudienceSelection =>
  audience.kind === "contacts"
    ? { contactIds: audience.contactIds }
    : {
        search: audience.search || undefined,
        tagIds: audience.tagIds,
        tagMatch: audience.tagMatch,
        campaigns: audience.campaigns,
      };

/** The contacts of an audience, now. More than a campaign takes is a 422. */
export async function resolveAudience(
  audience: IEmailAudience,
  accountId: string,
  dto: EmailAudience,
): Promise<ResolvedAudience> {
  const max = EMAIL_CAMPAIGN_LIMITS.maxRecipients;
  const contacts = await audience.find(accountId, selectionOf(dto), max + 1);
  if (contacts.length > max) throw emailAudienceTooLarge(max);
  const reachable = contacts.filter((contact) => contact.email);
  const sendable = reachable.filter((contact) => !contact.emailUnsubscribed);
  const recipients = sendable.flatMap(({ id, email }) =>
    email ? [{ contactId: id, email }] : [],
  );
  return {
    recipients,
    contacts: sendable,
    matched: contacts.length,
    withoutEmail: contacts.length - reachable.length,
    unsubscribed: reachable.length - recipients.length,
  };
}

/** What a campaign keeps of its template once it is scheduled or started. */
export const copyOf = (template: EmailTemplate): EmailCampaignCopy => ({
  subject: template.subject,
  html: template.html,
});
