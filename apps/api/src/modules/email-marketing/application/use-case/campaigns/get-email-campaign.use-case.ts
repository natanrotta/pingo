import { inject, injectable } from "tsyringe";
import {
  emailVariablesOf,
  estimateSendDays,
  missingEmailVariables,
  type EmailMissingVariableDTO,
  type EmailCampaignDetailDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { loadCampaign } from "@modules/email-marketing/application/service/campaign-lookup.service";
import type { EmailCampaign } from "@modules/email-marketing/domain/entity/email-campaign.entity";
import type { IEmailAudience } from "@modules/email-marketing/domain/provider/email-audience.interface";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";
import { CAMPAIGN_LIST_LIMIT } from "./list-email-campaigns.use-case";

/** A campaign with how long the rest takes, sharing the daily limit with
 *  the other campaigns being sent. */
@injectable()
export class GetEmailCampaignUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailTemplatesRepository)
    private readonly templates: IEmailTemplatesRepository,
    @inject(DI_TOKENS.EmailAudience)
    private readonly audience: IEmailAudience,
  ) {}

  async execute(
    accountId: string,
    id: string,
  ): Promise<EmailCampaignDetailDTO> {
    const campaign = await loadCampaign(this.campaigns, accountId, id);
    const [connection, sending] = await Promise.all([
      this.connections.find(accountId),
      this.campaigns.list(
        accountId,
        { status: "SENDING" },
        CAMPAIGN_LIST_LIMIT,
      ),
    ]);
    const others = sending.filter((other) => other.id !== id);
    const finished = ["COMPLETED", "CANCELED"].includes(campaign.status);
    return {
      ...campaign.toJSON(),
      estimatedDays:
        connection && !finished
          ? estimateSendDays(
              campaign.remaining,
              others.map((other) => other.remaining),
              connection.dailyLimit,
            )
          : null,
      sharingWith: others.length,
      missingVariables: await this.missingVariables(accountId, campaign),
    };
  }

  /** Before it is sent, who has nothing for a variable: said while the
   *  template or the contacts can still be fixed. */
  private async missingVariables(
    accountId: string,
    campaign: EmailCampaign,
  ): Promise<EmailMissingVariableDTO[]> {
    if (!["DRAFT", "SCHEDULED"].includes(campaign.status)) return [];
    // A scheduled one keeps the copy it took; a draft has none yet.
    const content =
      campaign.copy ??
      (await this.templates.findById(accountId, campaign.templateId));
    if (!content || emailVariablesOf(content).length === 0) return [];
    const contactIds = await this.campaigns.recipientContactIds(
      accountId,
      campaign.id,
    );
    const contacts = await this.audience.find(
      accountId,
      { contactIds },
      contactIds.length,
    );
    return missingEmailVariables(
      content,
      contacts.filter(
        ({ email, emailUnsubscribed }) => email && !emailUnsubscribed,
      ),
    );
  }
}
