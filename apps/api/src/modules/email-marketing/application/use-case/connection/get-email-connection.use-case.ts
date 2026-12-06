import { inject, injectable } from "tsyringe";
import type { EmailConnectionDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { connectionDTO } from "@modules/email-marketing/application/service/email-webhook.service";
import type { IEmailWebhookEndpoint } from "@modules/email-marketing/domain/provider/email-webhook-endpoint.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

/** The account's connection, masked, with its webhook; `null` when it has
 *  none. */
@injectable()
export class GetEmailConnectionUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailWebhookEndpoint)
    private readonly endpoint: IEmailWebhookEndpoint,
  ) {}

  async execute(accountId: string): Promise<EmailConnectionDTO | null> {
    const connection = await this.connections.find(accountId);
    return connection ? connectionDTO(connection, this.endpoint) : null;
  }
}
