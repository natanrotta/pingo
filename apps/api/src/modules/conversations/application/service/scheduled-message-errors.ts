import type {
  ScheduledMessageLimitDetails,
  ScheduledMessageTimeInvalidDetails,
} from "@pingo/shared-types";
import { SCHEDULED_MESSAGE_LIMITS } from "@pingo/shared-types";
import { ConflictError, NotFoundError, ValidationError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { i18n } from "@shared/i18n";

export const scheduledMessageNotFound = (): NotFoundError =>
  new NotFoundError(
    "Scheduled message not found",
    undefined,
    ErrorCodes.SCHEDULED_MESSAGE_NOT_FOUND,
  );

export const scheduledMessageTimeInvalid = (
  reason: ScheduledMessageTimeInvalidDetails["reason"],
): ValidationError =>
  new ValidationError(
    "A message is scheduled 5 minutes to 90 days ahead",
    { reason } satisfies ScheduledMessageTimeInvalidDetails,
    ErrorCodes.SCHEDULED_MESSAGE_TIME_INVALID,
  );

export const scheduledMessageLimitReached = (): ConflictError =>
  new ConflictError(
    "The chat already has its most scheduled messages",
    {
      max: SCHEDULED_MESSAGE_LIMITS.maxPerChat,
    } satisfies ScheduledMessageLimitDetails,
    ErrorCodes.SCHEDULED_MESSAGE_LIMIT_REACHED,
  );

export const scheduledMessageNotEditable = (): ConflictError =>
  new ConflictError(
    "The scheduled message was sent or canceled, or is being sent",
    undefined,
    ErrorCodes.SCHEDULED_MESSAGE_NOT_EDITABLE,
  );

/**
 * How the failure of a scheduled message reads in a language: the sentence of
 * its `ErrorCode`, the same one the request that sends by hand would answer
 * with. A code with no sentence reads as the general failure.
 */
export const failureTextIn =
  (language: string) =>
  (code: string): string => {
    const key = `errors:${code}`;
    return i18n.t(
      i18n.exists(key, { lng: language })
        ? key
        : `errors:${ErrorCodes.SCHEDULED_MESSAGE_SEND_FAILED}`,
      { lng: language },
    );
  };
