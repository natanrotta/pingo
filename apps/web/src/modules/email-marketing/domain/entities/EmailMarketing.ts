/**
 * The account's MillionSend connection and its e-mail templates. The wire
 * contract is declared once in `@pingo/shared-types`.
 */
import type {
  CreateEmailTemplateRequestDTO,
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
