import { EMAIL_CAMPAIGN_LIMITS } from "@pingo/shared-types";
import type { EmailAudience } from "@modules/email-marketing/application/dto/email-campaign.dto";
import type { EmailCampaignCopy } from "@modules/email-marketing/domain/entity/email-campaign.entity";
import type { EmailTemplate } from "@modules/email-marketing/domain/entity/email-template.entity";
import type {
  AudienceSelection,
  IEmailAudience,
} from "@modules/email-marketing/domain/provider/email-audience.interface";
import type {
  IEmailCampaignsRepository,
  RecipientData,
} from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import { emailAudienceTooLarge } from "./email-errors";

export interface ResolvedAudience {
  /** Who gets it: a live contact with an e-mail, not unsubscribed, in no
   *  other variation. */
  recipients: RecipientData[];
  matched: number;
  withoutEmail: number;
  unsubscribed: number;
  inOtherVariation: number;
}

export const selectionOf = (audience: EmailAudience): AudienceSelection =>
  audience.kind === "contacts"
    ? { contactIds: audience.contactIds }
    : {
        search: audience.search || undefined,
        tagIds: audience.tagIds,
        tagMatch: audience.tagMatch,
      };

/**
 * The contacts of an audience, now. More than a campaign takes is a 422.
 * Inside a test, the contacts another variation has (but the campaigns of
 * `except`) are counted and left out: the database refuses them anyway.
 */
export async function resolveAudience(
  audience: IEmailAudience,
  campaigns: IEmailCampaignsRepository,
  accountId: string,
  dto: EmailAudience,
  test: { id: string; except: string[] } | null,
): Promise<ResolvedAudience> {
  const max = EMAIL_CAMPAIGN_LIMITS.maxRecipients;
  const contacts = await audience.find(accountId, selectionOf(dto), max + 1);
  if (contacts.length > max) throw emailAudienceTooLarge(max);
  const reachable = contacts.filter((contact) => contact.email);
  const withEmail = reachable.flatMap((contact) =>
    contact.email && !contact.emailUnsubscribed
      ? [{ contactId: contact.id, email: contact.email }]
      : [],
  );
  const taken = test
    ? new Set(
        (
          await campaigns.findTaken(
            accountId,
            test.id,
            withEmail.map((recipient) => recipient.contactId),
            test.except,
          )
        ).map((row) => row.contactId),
      )
    : new Set<string>();
  return {
    recipients: withEmail.filter(
      (recipient) => !taken.has(recipient.contactId),
    ),
    matched: contacts.length,
    withoutEmail: contacts.length - reachable.length,
    unsubscribed: reachable.length - withEmail.length,
    inOtherVariation: taken.size,
  };
}

/** What a campaign keeps of its template once it is scheduled or started. */
export const copyOf = (template: EmailTemplate): EmailCampaignCopy => ({
  subject: template.subject,
  preheader: template.preheader,
  ctaUrl: template.ctaUrl,
  html: template.html,
});
