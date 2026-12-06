import { inject, injectable } from "tsyringe";
import {
  estimateSendDays,
  type EmailAudiencePreviewDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { PreviewEmailAudienceDTO } from "@modules/email-marketing/application/dto/email-campaign.dto";
import { resolveAudience } from "@modules/email-marketing/application/service/campaign-audience.service";
import type { IEmailAudience } from "@modules/email-marketing/domain/provider/email-audience.interface";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import { CAMPAIGN_LIST_LIMIT } from "./list-email-campaigns.use-case";

/** The review of the wizard: who an audience reaches, who is left out and
 *  why, and how many days it takes. Saves nothing. */
@injectable()
export class PreviewEmailAudienceUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailAudience)
    private readonly audience: IEmailAudience,
  ) {}

  async execute(
    accountId: string,
    dto: PreviewEmailAudienceDTO,
  ): Promise<EmailAudiencePreviewDTO> {
    const resolved = await resolveAudience(
      this.audience,
      accountId,
      dto.audience,
    );
    const [connection, sending] = await Promise.all([
      this.connections.find(accountId),
      this.campaigns.list(
        accountId,
        { status: "SENDING" },
        CAMPAIGN_LIST_LIMIT,
      ),
    ]);
    return {
      matched: resolved.matched,
      withoutEmail: resolved.withoutEmail,
      unsubscribed: resolved.unsubscribed,
      recipients: resolved.recipients.length,
      estimatedDays: connection
        ? estimateSendDays(
            resolved.recipients.length,
            sending.map((campaign) => campaign.remaining),
            connection.dailyLimit,
          )
        : null,
    };
  }
}
