import { inject, injectable } from "tsyringe";
import type { EmailAbTestDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import { CAMPAIGN_LIST_LIMIT } from "../campaigns/list-email-campaigns.use-case";

/** The account's A/B/C/D tests, each with its variations by letter: a test
 *  is only the campaigns that share it. */
@injectable()
export class ListEmailAbTestsUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
  ) {}

  async execute(accountId: string): Promise<EmailAbTestDTO[]> {
    const tests = new Map<string, EmailAbTestDTO>();
    const campaigns = await this.campaigns.list(
      accountId,
      {},
      CAMPAIGN_LIST_LIMIT,
    );
    for (const campaign of campaigns) {
      const ab = campaign.abTest;
      if (!ab) continue;
      const test = tests.get(ab.id) ?? {
        id: ab.id,
        name: ab.name,
        variations: [],
      };
      test.variations.push({
        campaignId: campaign.id,
        name: campaign.name,
        label: ab.label,
        status: campaign.status,
        recipients: campaign.counts.total,
      });
      tests.set(ab.id, test);
    }
    return [...tests.values()].map((test) => ({
      ...test,
      variations: test.variations.sort((a, b) =>
        a.label.localeCompare(b.label),
      ),
    }));
  }
}
