import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import { deleteWebhookQuietly } from "@modules/email-marketing/application/service/email-webhook.service";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/** Deletes Pingo's webhook at MillionSend (best effort), pauses the
 *  campaigns being sent or scheduled, then erases the connection and its key
 *  for good (a credential is not kept soft-deleted). Done twice, the second
 *  does nothing. */
@injectable()
export class DisconnectEmailConnectionUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailCampaignProvider)
    private readonly provider: IEmailCampaignProvider,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(accountId: string, origin: ChangeOrigin): Promise<void> {
    const found = await this.connections.findWithKey(accountId);
    if (found?.connection.webhookId) {
      await deleteWebhookQuietly(
        this.provider,
        [found.apiKey],
        found.connection.webhookId,
        this.logger,
        accountId,
      );
    }
    await this.campaigns.pauseAll(
      accountId,
      ["SENDING", "SCHEDULED"],
      "disconnected",
      origin,
    );
    await this.connections.delete(accountId);
  }
}
