import { inject, injectable } from "tsyringe";
import { type ContactEmailDTO, MAX_CONTACT_EMAILS } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { emailContactNotFound } from "@modules/email-marketing/application/service/email-errors";
import type { IEmailAudience } from "@modules/email-marketing/domain/provider/email-audience.interface";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";

/** The e-mails of the campaigns a contact was sent, the newest first, with
 *  what it did with each. */
@injectable()
export class ListContactEmailsUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailAudience)
    private readonly audience: IEmailAudience,
  ) {}

  async execute(
    accountId: string,
    contactId: string,
    limit = MAX_CONTACT_EMAILS,
  ): Promise<ContactEmailDTO[]> {
    const [contact] = await this.audience.find(
      accountId,
      { contactIds: [contactId] },
      1,
    );
    if (!contact) throw emailContactNotFound();
    return this.campaigns.listByContact(accountId, contactId, limit);
  }
}
