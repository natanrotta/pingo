import { inject, injectable } from "tsyringe";
import {
  estimateSendDays,
  type EmailCampaignDetailDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { loadCampaign } from "@modules/email-marketing/application/service/campaign-lookup.service";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import { CAMPAIGN_LIST_LIMIT } from "./list-email-campaigns.use-case";

/** A campaign with how long the rest takes, sharing the daily limit with
 *  the other campaigns being sent, and, for a variation of a test, every
 *  variation's metrics side by side. */
@injectable()
export class GetEmailCampaignUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
  ) {}

  async execute(
    accountId: string,
    id: string,
  ): Promise<EmailCampaignDetailDTO> {
    const campaign = await loadCampaign(this.campaigns, accountId, id);
    const [connection, sending, variations] = await Promise.all([
      this.connections.find(accountId),
      this.campaigns.list(
        accountId,
        { status: "SENDING" },
        CAMPAIGN_LIST_LIMIT,
      ),
      campaign.abTest
        ? this.campaigns.findVariations(accountId, campaign.abTest.id)
        : Promise.resolve([]),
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
      abComparison: variations.flatMap((variation) => {
        const dto = variation.toJSON();
        return dto.abTest
          ? [
              {
                campaignId: dto.id,
                name: dto.name,
                label: dto.abTest.label,
                status: dto.status,
                metrics: dto.metrics,
              },
            ]
          : [];
      }),
    };
  }
}
