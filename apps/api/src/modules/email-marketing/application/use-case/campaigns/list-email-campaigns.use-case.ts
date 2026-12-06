import { inject, injectable } from "tsyringe";
import type {
  EmailCampaignDTO,
  EmailCampaignStatus,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";

/** The most a list shows: an account makes a few campaigns a week. */
export const CAMPAIGN_LIST_LIMIT = 200;

/** The account's campaigns, the newest first, with their counts. */
@injectable()
export class ListEmailCampaignsUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
  ) {}

  async execute(
    accountId: string,
    filter: { status?: EmailCampaignStatus },
  ): Promise<EmailCampaignDTO[]> {
    const campaigns = await this.campaigns.list(
      accountId,
      filter,
      CAMPAIGN_LIST_LIMIT,
    );
    return campaigns.map((campaign) => campaign.toJSON());
  }
}
