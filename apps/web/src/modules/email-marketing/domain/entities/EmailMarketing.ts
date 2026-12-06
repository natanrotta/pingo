/**
 * The account's MillionSend connection, its e-mail templates and campaigns. The wire
 * contract is declared once in `@pingo/shared-types`.
 */
import type {
  CreateEmailCampaignRequestDTO,
  CreateEmailTemplateRequestDTO,
  EmailAbSplitDTO,
  EmailAbTakenDTO,
  EmailAbTestDTO,
  EmailAudiencePreviewDTO,
  EmailCampaignDetailDTO,
  EmailCampaignDTO,
  EmailQuotaDTO,
  EmailRecipientDTO,
  EmailRecipientPageDTO,
  PreviewEmailAudienceRequestDTO,
  UpdateEmailCampaignRequestDTO,
  EmailConnectionCheckDTO,
  EmailConnectionDTO,
  EmailTemplateDTO,
  EmailTestSendDTO,
  SaveEmailConnectionRequestDTO,
  UpdateEmailSenderRequestDTO,
  UpdateEmailTemplateRequestDTO,
} from "@pingo/shared-types";

export type {
  EmailConnectionStatus,
  EmailDomainNotVerifiedDetails,
  EmailTemplateVariable,
} from "@pingo/shared-types";

export type EmailConnection = EmailConnectionDTO;
export type EmailConnectionCheck = EmailConnectionCheckDTO;
export type SaveEmailConnectionInput = SaveEmailConnectionRequestDTO;
export type UpdateEmailSenderInput = UpdateEmailSenderRequestDTO;

export type EmailTemplate = EmailTemplateDTO;
export type CreateEmailTemplateInput = CreateEmailTemplateRequestDTO;
export type UpdateEmailTemplateInput = UpdateEmailTemplateRequestDTO;
export type EmailTestSend = EmailTestSendDTO;

export type {
  EmailAbLabel,
  EmailAudienceDTO as EmailAudience,
  EmailCampaignAction,
  EmailCampaignPauseReason,
  EmailCampaignStatus,
  EmailRecipientStatus,
} from "@pingo/shared-types";

export type EmailCampaign = EmailCampaignDTO;
export type EmailCampaignDetail = EmailCampaignDetailDTO;
export type CreateEmailCampaignInput = CreateEmailCampaignRequestDTO;
export type UpdateEmailCampaignInput = UpdateEmailCampaignRequestDTO;
export type EmailQuota = EmailQuotaDTO;
export type EmailRecipient = EmailRecipientDTO;
export type EmailRecipientPage = EmailRecipientPageDTO;
export type EmailAudiencePreviewInput = PreviewEmailAudienceRequestDTO;
export type EmailAudiencePreview = EmailAudiencePreviewDTO;
export type EmailAbTest = EmailAbTestDTO;
export type EmailAbSplit = EmailAbSplitDTO;
export type EmailAbTaken = EmailAbTakenDTO;

/** The page and the filter of a campaign's recipients. */
export interface EmailRecipientQuery {
  status?: EmailRecipientStatusFilter;
  cursor?: string;
  limit?: number;
}
type EmailRecipientStatusFilter = EmailRecipientDTO["status"];
