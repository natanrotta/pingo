import { inject, injectable } from "tsyringe";
import type { EmailCampaignDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import { loadCampaign } from "@modules/email-marketing/application/service/campaign-lookup.service";
import { emailCampaignInvalidState } from "@modules/email-marketing/application/service/email-errors";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";

/** "Pausar": the send job stops sending it (an e-mail already in flight ends). */
@injectable()
export class PauseEmailCampaignUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
  ) {}

  async execute(
    accountId: string,
    id: string,
    origin: ChangeOrigin,
  ): Promise<EmailCampaignDTO> {
    await loadCampaign(this.campaigns, accountId, id, ["SENDING"]);
    const done = await this.campaigns.transition(accountId, id, {
      from: ["SENDING"],
      to: "PAUSED",
      origin,
      pausedReason: "user",
    });
    if (!done) throw emailCampaignInvalidState("COMPLETED");
    return (await loadCampaign(this.campaigns, accountId, id)).toJSON();
  }
}
