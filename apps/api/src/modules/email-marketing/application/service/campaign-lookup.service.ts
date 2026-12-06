import type { EmailCampaignStatus } from "@pingo/shared-types";
import type { EmailCampaign } from "@modules/email-marketing/domain/entity/email-campaign.entity";
import type { EmailTemplate } from "@modules/email-marketing/domain/entity/email-template.entity";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";
import {
  emailCampaignInvalidState,
  emailCampaignNotFound,
  emailNotConnected,
  emailTemplateNotFound,
} from "./email-errors";

/** The account's campaign, in one of `statuses` (any when absent): 404 when
 *  it is not the account's, 409 when its status does not allow it. */
export async function loadCampaign(
  campaigns: IEmailCampaignsRepository,
  accountId: string,
  id: string,
  statuses?: EmailCampaignStatus[],
): Promise<EmailCampaign> {
  const campaign = await campaigns.findById(accountId, id);
  if (!campaign) throw emailCampaignNotFound();
  if (statuses && !statuses.includes(campaign.status)) {
    throw emailCampaignInvalidState(campaign.status);
  }
  return campaign;
}

export async function loadTemplate(
  templates: IEmailTemplatesRepository,
  accountId: string,
  id: string,
): Promise<EmailTemplate> {
  const template = await templates.findById(accountId, id);
  if (!template) throw emailTemplateNotFound();
  return template;
}

/** A campaign leaves DRAFT only with a connection to send it (409). */
export async function assertConnected(
  connections: IEmailConnectionsRepository,
  accountId: string,
): Promise<void> {
  if (!(await connections.find(accountId))) throw emailNotConnected();
}
