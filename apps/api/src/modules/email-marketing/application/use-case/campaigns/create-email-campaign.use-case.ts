import { randomUUID } from "node:crypto";
import { inject, injectable } from "tsyringe";
import {
  EMAIL_AB_LABELS,
  EMAIL_CAMPAIGN_LIMITS,
  type EmailCampaignDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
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
  emailAbContactConflict,
  emailAbScheduleMismatch,
  emailAbTestFull,
  emailAbTestNotFound,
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
 * (contacts without an e-mail never are); a contact already in another
 * variation of the test is a 409 with how many. Leaving DRAFT copies the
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
  ) {}

  async execute(
    accountId: string,
    dto: CreateEmailCampaignDTO,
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
    const abTest = await this.testOf(accountId, dto);
    if (dto.action === "schedule" && dto.scheduledAt) {
      const refusal = scheduleRefusal(dto.scheduledAt, now);
      if (refusal) throw emailScheduleInvalid(refusal);
    }
    if (dto.action !== "draft") {
      await assertConnected(this.connections, accountId);
    }
    const { recipients, inOtherVariation } = await resolveAudience(
      this.audience,
      this.campaigns,
      accountId,
      dto.audience,
      abTest ? { id: abTest.id, except: [] } : null,
    );
    if (inOtherVariation > 0) throw emailAbContactConflict(inOtherVariation);
    if (dto.action !== "draft" && recipients.length === 0) {
      throw emailAudienceEmpty();
    }
    const campaign = await this.campaigns.create(accountId, {
      name: dto.name,
      templateId: template.id,
      abTest,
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
    });
    return campaign.toJSON();
  }

  /** The test the campaign joins: an existing one (404, 4 letters at most,
   *  and the time of its scheduled variations), or a new one. */
  private async testOf(
    accountId: string,
    dto: CreateEmailCampaignDTO,
  ): Promise<{ id: string; name: string } | null> {
    if (!dto.abTest) return null;
    if ("name" in dto.abTest)
      return { id: randomUUID(), name: dto.abTest.name };
    const variations = await this.campaigns.findVariations(
      accountId,
      dto.abTest.id,
    );
    const first = variations[0]?.abTest;
    if (!first) throw emailAbTestNotFound();
    if (variations.length >= EMAIL_AB_LABELS.length) throw emailAbTestFull();
    const scheduled = variations.find((v) => v.status === "SCHEDULED");
    if (
      dto.action === "schedule" &&
      scheduled?.scheduledAt &&
      scheduled.scheduledAt.getTime() !== dto.scheduledAt?.getTime()
    ) {
      throw emailAbScheduleMismatch(scheduled.scheduledAt);
    }
    return { id: first.id, name: first.name };
  }
}
