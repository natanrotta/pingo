import { inject, injectable } from "tsyringe";
import type { EmailCampaignDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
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
  emailScheduleInvalid,
} from "@modules/email-marketing/application/service/email-errors";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";
import { scheduleRefusal } from "@modules/email-marketing/domain/value-object/email-schedule";

/**
 * Schedules a draft (copying its template now) or moves a scheduled
 * campaign: 5 minutes to 90 days ahead.
 */
@injectable()
export class ScheduleEmailCampaignUseCase {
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
    scheduledAt: Date,
    now = new Date(),
  ): Promise<EmailCampaignDTO> {
    const campaign = await loadCampaign(this.campaigns, accountId, id, [
      "DRAFT",
      "SCHEDULED",
    ]);
    const refusal = scheduleRefusal(scheduledAt, now);
    if (refusal) throw emailScheduleInvalid(refusal);
    await assertConnected(this.connections, accountId);
    if (campaign.counts.total === 0) throw emailAudienceEmpty();

    if (campaign.status === "SCHEDULED") {
      const moved = await this.campaigns.transition(accountId, id, {
        from: ["SCHEDULED"],
        to: "SCHEDULED",
        scheduledAt,
      });
      // It left SCHEDULED meanwhile (promoted, canceled).
      if (!moved) throw emailCampaignInvalidState("SENDING");
      await this.sendQueue.startAt(id, scheduledAt);
      return (await loadCampaign(this.campaigns, accountId, id)).toJSON();
    }

    const template = await loadTemplate(
      this.templates,
      accountId,
      campaign.templateId,
    );
    const done = await this.campaigns.transition(accountId, id, {
      from: ["DRAFT"],
      to: "SCHEDULED",
      scheduledAt,
      copy: copyOf(template),
    });
    if (!done) throw emailCampaignInvalidState("SCHEDULED");
    await this.sendQueue.startAt(id, scheduledAt);
    return (await loadCampaign(this.campaigns, accountId, id)).toJSON();
  }
}
