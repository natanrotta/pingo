import { inject, injectable } from "tsyringe";
import type { EmailCampaignDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { loadCampaign } from "@modules/email-marketing/application/service/campaign-lookup.service";
import { emailCampaignInvalidState } from "@modules/email-marketing/application/service/email-errors";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";

const CANCELABLE = ["DRAFT", "SCHEDULED", "SENDING", "PAUSED"] as const;

/** "Cancelar", for good: what was not sent never is. */
@injectable()
export class CancelEmailCampaignUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<EmailCampaignDTO> {
    await loadCampaign(this.campaigns, accountId, id, [...CANCELABLE]);
    // What it had not sent is settled with it; a variation's unsent
    // contacts are free for the test's other variations.
    const done = await this.campaigns.cancel(accountId, id, [...CANCELABLE]);
    if (!done) throw emailCampaignInvalidState("COMPLETED");
    return (await loadCampaign(this.campaigns, accountId, id)).toJSON();
  }
}
