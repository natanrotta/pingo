import { inject, injectable } from "tsyringe";
import {
  EMAIL_TRACKING_SUBDOMAIN,
  type EmailTrackingDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  markInvalidOnRefusal,
  openConnection,
} from "@modules/email-marketing/application/service/connection-key";
import { trackingDTO } from "@modules/email-marketing/application/service/email-tracking.service";
import type { IEmailCampaignProvider } from "@modules/email-marketing/domain/provider/email-campaign-provider.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

/**
 * "Ativar": turns open and click tracking on for the sender's domain, through
 * `links.<domain>`, or the tracking host it already has (changing it would
 * break the links of mail already sent). The answer carries the CNAME the
 * customer adds at their DNS provider.
 */
@injectable()
export class EnableEmailTrackingUseCase {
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
    const domainId = connection.providerDomainId;
    return trackingDTO(
      await markInvalidOnRefusal(this.connections, accountId, async () => {
        const current = await this.provider.domainTracking(apiKey, domainId);
        return this.provider.enableTracking(
          apiKey,
          domainId,
          current.subdomain ?? EMAIL_TRACKING_SUBDOMAIN,
        );
      }),
    );
  }
}
