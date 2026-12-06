import type {
  EmailAbConflictDetails,
  EmailAbScheduleMismatchDetails,
  EmailAudienceTooLargeDetails,
  EmailCampaignInvalidStateDetails,
  EmailCampaignLimitDetails,
  EmailCampaignStatus,
  EmailDomainNotVerifiedDetails,
  EmailProviderRejectedDetails,
  EmailScheduleInvalidDetails,
} from "@pingo/shared-types";
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

export const emailKeyInvalid = (): ValidationError =>
  new ValidationError(
    "MillionSend refused the API key",
    undefined,
    ErrorCodes.EMAIL_PROVIDER_KEY_INVALID,
  );

export const emailDomainNotVerified = (
  sendingDomains: string[],
): ValidationError =>
  new ValidationError(
    "The sender's domain cannot send campaigns with this key",
    { sendingDomains } satisfies EmailDomainNotVerifiedDetails,
    ErrorCodes.EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED,
  );

export const emailNotConnected = (): ConflictError =>
  new ConflictError(
    "The account has no MillionSend connection",
    undefined,
    ErrorCodes.EMAIL_PROVIDER_NOT_CONNECTED,
  );

export const emailProviderUnavailable = (): ServiceUnavailableError =>
  new ServiceUnavailableError(
    "MillionSend did not answer",
    undefined,
    ErrorCodes.EMAIL_PROVIDER_UNAVAILABLE,
  );

/** `reason` is the provider's error name (`daily_quota_exceeded`), never its
 *  message, which may quote the e-mail; `status` its HTTP status. */
export const emailProviderRejected = (
  reason: string,
  status: number,
): ValidationError =>
  new ValidationError(
    "MillionSend refused the e-mail",
    { reason, status } satisfies EmailProviderRejectedDetails,
    ErrorCodes.EMAIL_PROVIDER_REJECTED,
  );

/** The stored key did not open with the API's own cipher (a key rotated or
 *  lost here): a fault of Pingo, not a key MillionSend refused. As a 5xx the
 *  HTTP error handler reports it. */
export const emailKeyUnreadable = (): ServiceUnavailableError =>
  new ServiceUnavailableError(
    "The stored MillionSend key could not be opened",
    undefined,
    ErrorCodes.EMAIL_CONNECTION_KEY_UNREADABLE,
  );

export const emailTemplateNotFound = (): NotFoundError =>
  new NotFoundError(
    "E-mail template not found",
    undefined,
    ErrorCodes.EMAIL_TEMPLATE_NOT_FOUND,
  );

export const emailCampaignNotFound = (): NotFoundError =>
  new NotFoundError(
    "E-mail campaign not found",
    undefined,
    ErrorCodes.EMAIL_CAMPAIGN_NOT_FOUND,
  );

export const emailCampaignInvalidState = (
  status: EmailCampaignStatus,
): ConflictError =>
  new ConflictError(
    "The campaign cannot do this in its status",
    { status } satisfies EmailCampaignInvalidStateDetails,
    ErrorCodes.EMAIL_CAMPAIGN_INVALID_STATE,
  );

export const emailScheduleInvalid = (
  reason: EmailScheduleInvalidDetails["reason"],
): ValidationError =>
  new ValidationError(
    "A schedule is 5 minutes to 90 days ahead",
    { reason } satisfies EmailScheduleInvalidDetails,
    ErrorCodes.EMAIL_CAMPAIGN_SCHEDULE_INVALID,
  );

export const emailAudienceEmpty = (): ValidationError =>
  new ValidationError(
    "No contact of the audience has an e-mail",
    undefined,
    ErrorCodes.EMAIL_CAMPAIGN_AUDIENCE_EMPTY,
  );

export const emailAudienceTooLarge = (max: number): ValidationError =>
  new ValidationError(
    "The audience is larger than a campaign takes",
    { max } satisfies EmailAudienceTooLargeDetails,
    ErrorCodes.EMAIL_CAMPAIGN_AUDIENCE_TOO_LARGE,
  );

export const emailAbContactConflict = (conflicting: number): ConflictError =>
  new ConflictError(
    "Contacts already in another variation of the test",
    { conflicting } satisfies EmailAbConflictDetails,
    ErrorCodes.EMAIL_AB_CONTACT_CONFLICT,
  );

export const emailAbTestNotFound = (): NotFoundError =>
  new NotFoundError(
    "A/B test not found",
    undefined,
    ErrorCodes.EMAIL_AB_TEST_NOT_FOUND,
  );

export const emailAbTestFull = (): ValidationError =>
  new ValidationError(
    "The test already has its variations",
    undefined,
    ErrorCodes.EMAIL_AB_TEST_FULL,
  );

export const emailAbScheduleMismatch = (scheduledAt: Date): ConflictError =>
  new ConflictError(
    "Another variation of the test is scheduled for another time",
    {
      scheduledAt: scheduledAt.toISOString(),
    } satisfies EmailAbScheduleMismatchDetails,
    ErrorCodes.EMAIL_AB_SCHEDULE_MISMATCH,
  );

export const emailCampaignLimitReached = (max: number): ConflictError =>
  new ConflictError(
    "The account has its most open campaigns",
    { max } satisfies EmailCampaignLimitDetails,
    ErrorCodes.EMAIL_CAMPAIGN_LIMIT_REACHED,
  );

/** The API's public address is no https URL MillionSend can deliver to. */
export const emailWebhookUrlUnusable = (): ConflictError =>
  new ConflictError(
    "The API's public URL cannot receive MillionSend's webhook",
    undefined,
    ErrorCodes.EMAIL_WEBHOOK_URL_UNUSABLE,
  );
