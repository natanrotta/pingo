import { inject, injectable } from "tsyringe";
import type { EmailCampaignDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { copyOf } from "@modules/email-marketing/application/service/campaign-audience.service";
import {
  assertConnected,
  loadCampaign,
  loadTemplate,
} from "@modules/email-marketing/application/service/campaign-lookup.service";
import {
  emailAbScheduleMismatch,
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
 * campaign: 5 minutes to 90 days ahead. The variations of a test go out at
 * the same time: a draft variation takes the time of the scheduled ones (any
 * other is a 409), and moving one moves them all.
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
      if (campaign.abTest) {
        const moved = await this.campaigns.rescheduleTest(
          accountId,
          campaign.abTest.id,
          scheduledAt,
        );
        // It left SCHEDULED meanwhile (promoted, canceled).
        if (moved === 0) throw emailCampaignInvalidState("SENDING");
      } else {
        const moved = await this.campaigns.transition(accountId, id, {
          from: ["SCHEDULED"],
          to: "SCHEDULED",
          scheduledAt,
        });
        if (!moved) throw emailCampaignInvalidState("SENDING");
      }
      return (await loadCampaign(this.campaigns, accountId, id)).toJSON();
    }

    if (campaign.abTest) {
      const scheduled = (
        await this.campaigns.findVariations(accountId, campaign.abTest.id)
      ).find((variation) => variation.status === "SCHEDULED");
      if (
        scheduled?.scheduledAt &&
        scheduled.scheduledAt.getTime() !== scheduledAt.getTime()
      ) {
        throw emailAbScheduleMismatch(scheduled.scheduledAt);
      }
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
    return (await loadCampaign(this.campaigns, accountId, id)).toJSON();
  }
}
