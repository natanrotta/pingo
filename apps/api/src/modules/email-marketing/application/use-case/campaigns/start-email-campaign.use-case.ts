import { inject, injectable } from "tsyringe";
import type { EmailCampaignDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { IEmailSendQueue } from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import { copyOf } from "@modules/email-marketing/application/service/campaign-audience.service";
import {
  assertConnected,
  loadCampaign,
  loadTemplate,
} from "@modules/email-marketing/application/service/campaign-lookup.service";
import {
  emailAudienceEmpty,
  emailCampaignInvalidState,
} from "@modules/email-marketing/application/service/email-errors";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";

/** "Criar e iniciar" of a draft, or "Enviar agora" of a scheduled one: it
 *  becomes SENDING and the account's `email-send` job is asked for. A draft copies
 *  its template now; a scheduled one keeps the copy it took. */
@injectable()
export class StartEmailCampaignUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailTemplatesRepository)
    private readonly templates: IEmailTemplatesRepository,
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
      "DRAFT",
      "SCHEDULED",
    ]);
    await assertConnected(this.connections, accountId);
    if (campaign.counts.total === 0) throw emailAudienceEmpty();
    const copy =
      campaign.status === "DRAFT"
        ? copyOf(
            await loadTemplate(this.templates, accountId, campaign.templateId),
          )
        : undefined;
    const started = await this.campaigns.transition(accountId, id, {
      from: [campaign.status],
      to: "SENDING",
      origin,
      startedAt: now,
      scheduledAt: null,
      ...(copy ? { copy } : {}),
    });
    if (!started) throw emailCampaignInvalidState(campaign.status);
    await this.sendQueue.sendFor(accountId);
    return (await loadCampaign(this.campaigns, accountId, id)).toJSON();
  }
}
