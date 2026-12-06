import { inject, injectable } from "tsyringe";
import {
  DEFAULT_EMAIL_DAILY_LIMIT,
  type EmailConnectionDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { SaveEmailConnectionDTO } from "@modules/email-marketing/application/dto/email-connection.dto";
import { checkSender } from "@modules/email-marketing/application/service/connection-key";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

export interface SaveEmailConnectionInput extends SaveEmailConnectionDTO {
  accountId: string;
}

/**
 * Connects the account, or replaces its key and sender. MillionSend is asked
 * first: a refused key is 422 `EMAIL_PROVIDER_KEY_INVALID`, and a sender whose
 * domain cannot send campaigns with it is 422
 * `EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED`; then nothing is saved.
 */
@injectable()
export class SaveEmailConnectionUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailCampaignProvider)
    private readonly provider: IEmailCampaignProvider,
  ) {}

  async execute({
    accountId,
    apiKey,
    fromName,
    fromEmail,
    replyTo,
  }: SaveEmailConnectionInput): Promise<EmailConnectionDTO> {
    const { account, domain } = await checkSender(
      this.provider,
      apiKey,
      fromEmail,
    );
    const connection = await this.connections.save(accountId, {
      apiKey,
      fromName,
      fromEmail,
      replyTo: replyTo ?? null,
      domain: domain.name,
      providerDomainId: domain.id,
      dailyLimit: account.dailyLimit ?? DEFAULT_EMAIL_DAILY_LIMIT,
    });
    return connection.toJSON();
  }
}
