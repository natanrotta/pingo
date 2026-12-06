import { inject, injectable } from "tsyringe";
import type { EmailAbTakenDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { EmailAbTakenQuery } from "@modules/email-marketing/application/dto/email-campaign.dto";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";

/** Which contacts of a page another variation of the test has: the wizard
 *  shows them disabled ("Já na variação A"). A test of another account has
 *  none. */
@injectable()
export class FindEmailAbTakenUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
  ) {}

  async execute(
    accountId: string,
    abTestId: string,
    query: EmailAbTakenQuery,
  ): Promise<EmailAbTakenDTO> {
    return {
      taken: await this.campaigns.findTaken(
        accountId,
        abTestId,
        query.contactIds,
        query.campaignId ? [query.campaignId] : [],
      ),
    };
  }
}
