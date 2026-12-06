import { inject, injectable } from "tsyringe";
import type { EmailTrackingDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  markInvalidOnRefusal,
  openConnection,
} from "@modules/email-marketing/application/service/connection-key";
import { trackingDTO } from "@modules/email-marketing/application/service/email-tracking.service";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

/** Open and click tracking of the sender's domain, as MillionSend has it now
 *  ("Verificar" asks again). */
@injectable()
export class GetEmailTrackingUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailCampaignProvider)
    private readonly provider: IEmailCampaignProvider,
  ) {}

  async execute(accountId: string): Promise<EmailTrackingDTO> {
    const { connection, apiKey } = await openConnection(
      this.connections,
      accountId,
    );
    return trackingDTO(
      await markInvalidOnRefusal(this.connections, accountId, () =>
        this.provider.domainTracking(apiKey, connection.providerDomainId),
      ),
    );
  }
}
