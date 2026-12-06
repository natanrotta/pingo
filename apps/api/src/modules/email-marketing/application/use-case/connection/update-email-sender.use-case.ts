import { inject, injectable } from "tsyringe";
import type { EmailConnectionDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailSendQueue } from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import type { UpdateEmailSenderDTO } from "@modules/email-marketing/application/dto/email-connection.dto";
import {
  checkSender,
  markInvalidOnRefusal,
  openConnection,
} from "@modules/email-marketing/application/service/connection-key";
import {
  emailDailyLimitAbovePlan,
  emailNotConnected,
} from "@modules/email-marketing/application/service/email-errors";
import { connectionDTO } from "@modules/email-marketing/application/service/email-webhook.service";
import type { IEmailWebhookEndpoint } from "@modules/email-marketing/domain/provider/email-webhook-endpoint.interface";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type {
  EmailSenderChanges,
  IEmailConnectionsRepository,
} from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import { domainOf } from "@modules/email-marketing/domain/value-object/sending-domain";

export interface UpdateEmailSenderInput extends UpdateEmailSenderDTO {
  accountId: string;
}

/** Changes who the e-mails come from, and how many a day (at most the plan's
 *  daily quota, else 422 `EMAIL_DAILY_LIMIT_ABOVE_PLAN`; below 1 the DTO
 *  refuses). A sender on another
 *  domain is checked with MillionSend again, like a new connection. */
@injectable()
export class UpdateEmailSenderUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailCampaignProvider)
    private readonly provider: IEmailCampaignProvider,
    @inject(DI_TOKENS.EmailWebhookEndpoint)
    private readonly endpoint: IEmailWebhookEndpoint,
    @inject(DI_TOKENS.EmailSendQueue)
    private readonly sendQueue: IEmailSendQueue,
  ) {}

  async execute({
    accountId,
    ...changes
  }: UpdateEmailSenderInput): Promise<EmailConnectionDTO> {
    const update: EmailSenderChanges = { ...changes };
    const current = await this.connections.find(accountId);
    if (!current) throw emailNotConnected();
    const { dailyLimit } = changes;
    if (dailyLimit !== undefined && dailyLimit > current.planDailyLimit) {
      throw emailDailyLimitAbovePlan(current.planDailyLimit);
    }
    const { fromEmail } = changes;
    if (fromEmail && domainOf(fromEmail) !== current.domain) {
      const { apiKey } = await openConnection(this.connections, accountId);
      const { domain } = await markInvalidOnRefusal(
        this.connections,
        accountId,
        () => checkSender(this.provider, apiKey, fromEmail),
      );
      update.domain = domain.name;
      update.providerDomainId = domain.id;
    }
    const connection = await this.connections.updateSender(accountId, update);
    if (!connection) throw emailNotConnected();
    // A higher limit may leave quota for today.
    if (dailyLimit !== undefined) await this.sendQueue.sendFor(accountId);
    return connectionDTO(connection, this.endpoint);
  }
}
