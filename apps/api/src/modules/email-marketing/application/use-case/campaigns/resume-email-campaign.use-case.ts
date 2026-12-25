import { inject, injectable } from "tsyringe";
import type { EmailCampaignDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { IEmailSendQueue } from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import {
  assertConnected,
  loadCampaign,
} from "@modules/email-marketing/application/service/campaign-lookup.service";
import { emailCampaignInvalidState } from "@modules/email-marketing/application/service/email-errors";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";

/** "Retomar": a paused campaign is sent again from where it stopped. A
 *  connection that still refuses pauses it again at the next round. */
@injectable()
export class ResumeEmailCampaignUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailSendQueue)
    private readonly sendQueue: IEmailSendQueue,
  ) {}

  async execute(
    accountId: string,
    id: string,
    origin: ChangeOrigin,
    now = new Date(),
  ): Promise<EmailCampaignDTO> {
    const campaign = await loadCampaign(this.campaigns, accountId, id, [
      "PAUSED",
    ]);
    await assertConnected(this.connections, accountId);
    const done = await this.campaigns.transition(accountId, id, {
      from: ["PAUSED"],
      to: "SENDING",
      origin,
      pausedReason: null,
      // Paused while scheduled (a disconnection): it sends now, unscheduled.
      scheduledAt: null,
      // A campaign paused before its time (a disconnection) starts now.
      ...(campaign.startedAt ? {} : { startedAt: now }),
    });
    if (!done) throw emailCampaignInvalidState("CANCELED");
    await this.sendQueue.sendFor(accountId);
    return (await loadCampaign(this.campaigns, accountId, id)).toJSON();
  }
}
