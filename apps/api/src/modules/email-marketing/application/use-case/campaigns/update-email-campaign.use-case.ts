import { inject, injectable } from "tsyringe";
import type { EmailCampaignDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { UpdateEmailCampaignDTO } from "@modules/email-marketing/application/dto/email-campaign.dto";
import {
  copyOf,
  resolveAudience,
} from "@modules/email-marketing/application/service/campaign-audience.service";
import {
  loadCampaign,
  loadTemplate,
} from "@modules/email-marketing/application/service/campaign-lookup.service";
import {
  emailAbContactConflict,
  emailAudienceEmpty,
  emailCampaignInvalidState,
} from "@modules/email-marketing/application/service/email-errors";
import type { IEmailAudience } from "@modules/email-marketing/domain/provider/email-audience.interface";
import type {
  EmailCampaignChanges,
  IEmailCampaignsRepository,
} from "@modules/email-marketing/domain/repository/email-campaigns-repository.interface";
import type { IEmailTemplatesRepository } from "@modules/email-marketing/domain/repository/email-templates-repository.interface";

const EDITABLE = ["DRAFT", "SCHEDULED"] as const;

/**
 * Edits a draft or a scheduled campaign: its name, template (a scheduled
 * one copies the new template now) and audience (saved again whole). Once it
 * is sending, nothing of it changes.
 */
@injectable()
export class UpdateEmailCampaignUseCase {
  constructor(
    @inject(DI_TOKENS.EmailCampaignsRepository)
    private readonly campaigns: IEmailCampaignsRepository,
    @inject(DI_TOKENS.EmailTemplatesRepository)
    private readonly templates: IEmailTemplatesRepository,
    @inject(DI_TOKENS.EmailAudience)
    private readonly audience: IEmailAudience,
  ) {}

  async execute(
    accountId: string,
    id: string,
    dto: UpdateEmailCampaignDTO,
  ): Promise<EmailCampaignDTO> {
    const campaign = await loadCampaign(this.campaigns, accountId, id, [
      ...EDITABLE,
    ]);
    const changes: EmailCampaignChanges = { name: dto.name };
    if (dto.templateId) {
      const template = await loadTemplate(
        this.templates,
        accountId,
        dto.templateId,
      );
      changes.templateId = template.id;
      if (campaign.status === "SCHEDULED") changes.copy = copyOf(template);
    }
    if (dto.audience) {
      const { recipients, inOtherVariation } = await resolveAudience(
        this.audience,
        this.campaigns,
        accountId,
        dto.audience,
        campaign.abTest ? { id: campaign.abTest.id, except: [id] } : null,
      );
      if (inOtherVariation > 0) throw emailAbContactConflict(inOtherVariation);
      if (campaign.status === "SCHEDULED" && recipients.length === 0) {
        throw emailAudienceEmpty();
      }
      changes.recipients = recipients;
    }
    const updated = await this.campaigns.update(
      accountId,
      id,
      [...EDITABLE],
      changes,
    );
    // It started (or was canceled) in the meantime.
    if (!updated) throw emailCampaignInvalidState("SENDING");
    return updated.toJSON();
  }
}
