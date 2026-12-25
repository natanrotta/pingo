import { inject, injectable } from "tsyringe";
import {
  EMAIL_CAMPAIGN_LIMITS,
  type EmailCampaignDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { IEmailSendQueue } from "@modules/email-marketing/domain/provider/email-send-queue.interface";
import type { CreateEmailCampaignDTO } from "@modules/email-marketing/application/dto/email-campaign.dto";
import {
  copyOf,
  resolveAudience,
} from "@modules/email-marketing/application/service/campaign-audience.service";
import {
  assertConnected,
  loadTemplate,
} from "@modules/email-marketing/application/service/campaign-lookup.service";
import {
  emailAudienceEmpty,
  emailCampaignLimitReached,
  emailScheduleInvalid,
} from "@modules/email-marketing/application/service/email-errors";
import type { IEmailAudience } from "@modules/email-marketing/domain/provider/email-audience.interface";
import type { IEmailCampaignsRepository } from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailConnectionsRepository } from "@modules/email-marketing/domain/repository/email-connections-repository.interface";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";
import { scheduleRefusal } from "@modules/email-marketing/domain/value-object/email-schedule";

/**
 * A campaign: a draft, started now, or scheduled. Its audience is saved now
 * (contacts without an e-mail never are). Leaving DRAFT copies the
 * template and needs a connection and at least one recipient. An account
 * keeps at most `maxOpenCampaigns` open (409).
 */
@injectable()
export class CreateEmailCampaignUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailTemplatesRepository)
    private readonly templates: IEmailTemplatesRepository,
    @inject(DI_TOKENS.EmailConnectionsRepository)
    private readonly connections: IEmailConnectionsRepository,
    @inject(DI_TOKENS.EmailAudience)
    private readonly audience: IEmailAudience,
    @inject(DI_TOKENS.EmailSendQueue)
    private readonly sendQueue: IEmailSendQueue,
  ) {}

  async execute(
    accountId: string,
    dto: CreateEmailCampaignDTO,
    origin: ChangeOrigin,
    now = new Date(),
  ): Promise<EmailCampaignDTO> {
    const max = EMAIL_CAMPAIGN_LIMITS.maxOpenCampaigns;
    if ((await this.campaigns.countOpen(accountId)) >= max) {
      throw emailCampaignLimitReached(max);
    }
    const template = await loadTemplate(
      this.templates,
      accountId,
      dto.templateId,
    );
    if (dto.action === "schedule" && dto.scheduledAt) {
      const refusal = scheduleRefusal(dto.scheduledAt, now);
      if (refusal) throw emailScheduleInvalid(refusal);
    }
    if (dto.action !== "draft") {
      await assertConnected(this.connections, accountId);
    }
    const { recipients } = await resolveAudience(
      this.audience,
      accountId,
      dto.audience,
    );
    if (dto.action !== "draft" && recipients.length === 0) {
      throw emailAudienceEmpty();
    }
    const campaign = await this.campaigns.create(accountId, {
      name: dto.name,
      templateId: template.id,
      status:
        dto.action === "start"
          ? "SENDING"
          : dto.action === "schedule"
            ? "SCHEDULED"
            : "DRAFT",
      copy: dto.action === "draft" ? null : copyOf(template),
      scheduledAt: dto.action === "schedule" ? (dto.scheduledAt ?? null) : null,
      startedAt: dto.action === "start" ? now : null,
      recipients,
      origin,
    });
    if (dto.action === "start") await this.sendQueue.sendFor(accountId);
    if (dto.action === "schedule" && dto.scheduledAt) {
      await this.sendQueue.startAt(campaign.id, dto.scheduledAt);
    }
    return campaign.toJSON();
  }
}
