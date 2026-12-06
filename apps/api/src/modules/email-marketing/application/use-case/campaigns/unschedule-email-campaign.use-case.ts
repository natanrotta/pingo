import { inject, injectable } from "tsyringe";
import type { EmailCampaignDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { loadCampaign } from "@modules/email-marketing/application/service/campaign-lookup.service";
import { emailCampaignInvalidState } from "@modules/email-marketing/application/service/email-errors";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";

/** "Cancelar agendamento": a scheduled campaign goes back to a draft, its
 *  copy dropped (starting it again copies the template then). */
@injectable()
export class UnscheduleEmailCampaignUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<EmailCampaignDTO> {
    await loadCampaign(this.campaigns, accountId, id, ["SCHEDULED"]);
    const done = await this.campaigns.transition(accountId, id, {
      from: ["SCHEDULED"],
      to: "DRAFT",
      scheduledAt: null,
      copy: null,
    });
    if (!done) throw emailCampaignInvalidState("SENDING");
    return (await loadCampaign(this.campaigns, accountId, id)).toJSON();
  }
}
