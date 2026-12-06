import type { EmailDomainNotVerifiedDetails } from "@pingo/shared-types";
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
 *  message, which may quote the e-mail. */
export const emailProviderRejected = (reason: string): ValidationError =>
  new ValidationError(
    "MillionSend refused the e-mail",
    { reason },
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
