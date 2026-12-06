import { inject, injectable } from "tsyringe";
import {
  DEFAULT_EMAIL_DAILY_LIMIT,
  type EmailConnectionDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailSendQueue } from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import type { SaveEmailConnectionDTO } from "@modules/email-marketing/application/dto/email-connection.dto";
import { checkSender } from "@modules/email-marketing/application/service/connection-key";
import {
  connectionDTO,
  registerWebhook,
} from "@modules/email-marketing/application/service/email-webhook.service";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailWebhookEndpoint } from "@modules/email-marketing/domain/provider/email-webhook-endpoint.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

export interface SaveEmailConnectionInput extends SaveEmailConnectionDTO {
  accountId: string;
}

/**
 * Connects the account, or replaces its key and sender. MillionSend is asked
 * first: a refused key is 422 `EMAIL_PROVIDER_KEY_INVALID`, and a sender whose
 * domain cannot send campaigns with it is 422
 * `EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED`; then nothing is saved. The plan's
 * daily quota is stored: a new connection sends that many a day, a replaced
 * key keeps the user's limit (lowered to the quota when above). Once saved,
 * Pingo's webhook is registered with the key (the previous one deleted
 * after): a
 * failure there leaves the connection saved, and the screen says why.
 */
@injectable()
export class SaveEmailConnectionUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailCampaignProvider)
    private readonly provider: IEmailCampaignProvider,
    @inject(DI_TOKENS.EmailWebhookEndpoint)
    private readonly endpoint: IEmailWebhookEndpoint,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
    @inject(DI_TOKENS.EmailSendQueue)
    private readonly sendQueue: IEmailSendQueue,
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
    const previous = await this.connections.findWithKey(accountId);
    const saved = await this.connections.save(accountId, {
      apiKey,
      fromName,
      fromEmail,
      replyTo: replyTo ?? null,
      domain: domain.name,
      providerDomainId: domain.id,
      planDailyLimit: account.dailyLimit ?? DEFAULT_EMAIL_DAILY_LIMIT,
    });
    const { connection } = await registerWebhook(
      {
        provider: this.provider,
        connections: this.connections,
        endpoint: this.endpoint,
        logger: this.logger,
      },
      saved,
      apiKey,
      new Date(),
      // The old webhook goes once the new one is stored: the new key may
      // reach it, else the old one (unless it was revoked).
      [previous?.apiKey ?? null],
    );
    // A new key clears the pauses: what was waiting sends now.
    await this.sendQueue.sendFor(accountId);
    return connectionDTO(connection ?? saved, this.endpoint);
  }
}
