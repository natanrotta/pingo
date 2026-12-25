import type { ContactEmailDTO } from "@pingo/shared-types";
import type {
  CreateEmailCampaignInput,
  EmailAudiencePreview,
  EmailAudiencePreviewInput,
  EmailCampaign,
  EmailCampaignDetail,
  EmailCampaignStatus,
  EmailQuota,
  EmailRecipientPage,
  EmailRecipientQuery,
  UpdateEmailCampaignInput,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";

/** What a campaign can be told to do once saved. */
export type EmailCampaignCommand =
  | "start"
  | "unschedule"
  | "pause"
  | "resume"
  | "cancel";

export interface EmailCampaignRepository {
  quota(signal?: AbortSignal): Promise<EmailQuota>;
  /** The newest first. */
  list(status?: EmailCampaignStatus, signal?: AbortSignal): Promise<EmailCampaign[]>;
  getById(id: string, signal?: AbortSignal): Promise<EmailCampaignDetail>;
  create(input: CreateEmailCampaignInput): Promise<EmailCampaign>;
  update(id: string, input: UpdateEmailCampaignInput): Promise<EmailCampaign>;
  recipients(
    id: string,
    query: EmailRecipientQuery,
    signal?: AbortSignal,
  ): Promise<EmailRecipientPage>;
  /** What a contact was sent, the newest first. */
  listByContact(
    contactId: string,
    signal?: AbortSignal,
  ): Promise<ContactEmailDTO[]>;
  schedule(id: string, scheduledAt: string): Promise<EmailCampaign>;
  run(id: string, command: EmailCampaignCommand): Promise<EmailCampaign>;
  /** Who an audience reaches, saving nothing. */
  preview(
    input: EmailAudiencePreviewInput,
    signal?: AbortSignal,
  ): Promise<EmailAudiencePreview>;
}
