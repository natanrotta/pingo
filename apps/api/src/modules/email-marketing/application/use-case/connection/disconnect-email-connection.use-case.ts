import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

/** Pauses the campaigns being sent or scheduled, then erases the connection
 *  and its key for good (a credential is not kept soft-deleted). Done twice,
 *  the second does nothing. */
@injectable()
export class DisconnectEmailConnectionUseCase {
  constructor(
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
  ) {}

  async execute(accountId: string): Promise<void> {
    await this.campaigns.pauseAll(
      accountId,
      ["SENDING", "SCHEDULED"],
      "disconnected",
    );
    await this.connections.delete(accountId);
  }
}
