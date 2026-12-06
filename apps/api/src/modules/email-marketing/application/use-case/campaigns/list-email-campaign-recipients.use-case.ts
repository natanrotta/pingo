import { inject, injectable } from "tsyringe";
import type { EmailRecipientPageDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ListEmailRecipientsQuery } from "@modules/email-marketing/application/dto/email-campaign.dto";
import { loadCampaign } from "@modules/email-marketing/application/service/campaign-lookup.service";
import type { IEmailAudience } from "@modules/email-marketing/domain/provider/email-audience.interface";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";

/** A page of a campaign's recipients (keyset by id), filtered by status,
 *  engagement and a search on the e-mail or the contact's name, with each
 *  contact's name now; a deleted contact has none. */
@injectable()
export class ListEmailCampaignRecipientsUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailAudience)
    private readonly audience: IEmailAudience,
  ) {}

  async execute(
    accountId: string,
    campaignId: string,
    query: ListEmailRecipientsQuery,
  ): Promise<EmailRecipientPageDTO> {
    await loadCampaign(this.campaigns, accountId, campaignId);
    const { recipients, next } = await this.campaigns.listRecipients(
      accountId,
      campaignId,
      {
        status: query.status,
        engaged: query.engaged,
        search: query.search,
        after: query.cursor,
        limit: query.limit,
      },
    );
    const contactIds = recipients.map((recipient) => recipient.contactId);
    const names = new Map(
      (
        await this.audience.find(accountId, { contactIds }, contactIds.length)
      ).map((contact) => [contact.id, contact.name]),
    );
    return {
      recipients: recipients.map((recipient) =>
        recipient.toDTO(names.get(recipient.contactId) ?? null),
      ),
      nextCursor: next,
    };
  }
}
