import { inject, injectable } from "tsyringe";
import type { EmailConnectionDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { ErrorCodes } from "@shared/error/error-codes";
import { openConnection } from "@modules/email-marketing/application/service/connection-key";
import {
  connectionDTO,
  registerWebhook,
} from "@modules/email-marketing/application/service/email-webhook.service";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailWebhookEndpoint } from "@modules/email-marketing/domain/provider/email-webhook-endpoint.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/**
 * "Registrar de novo": creates a new webhook at MillionSend, with a new
 * secret, then deletes the one it replaces (also what to do after
 * `API_PUBLIC_URL` changed). When it cannot, the connection says why and the
 * error goes on: 409 `EMAIL_WEBHOOK_URL_UNUSABLE`, or MillionSend's
 * (a refused key also marks the connection INVALID).
 */
@injectable()
export class RegisterEmailWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailCampaignProvider)
    private readonly provider: IEmailCampaignProvider,
    @inject(DI_TOKENS.EmailWebhookEndpoint)
    private readonly endpoint: IEmailWebhookEndpoint,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(accountId: string): Promise<EmailConnectionDTO> {
    const { connection, apiKey } = await openConnection(
      this.connections,
      accountId,
    );
    const result = await registerWebhook(
      {
        provider: this.provider,
        connections: this.connections,
        endpoint: this.endpoint,
        logger: this.logger,
      },
      connection,
      apiKey,
      new Date(),
    );
    if (result.error) {
      if (result.error.code === ErrorCodes.EMAIL_PROVIDER_KEY_INVALID) {
        await this.connections.recordCheck(accountId, { status: "INVALID" });
      }
      throw result.error;
    }
    return connectionDTO(result.connection ?? connection, this.endpoint);
  }
}
