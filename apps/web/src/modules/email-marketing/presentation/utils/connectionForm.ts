import {
  ErrorCodes,
  type ValidationErrorDetails,
} from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import type {
  EmailDailyLimitAbovePlanDetails,
  EmailDomainNotVerifiedDetails,
} from "@/modules/email-marketing/domain/entities/EmailMarketing";

export interface ConnectionDraft {
  apiKey: string;
  fromName: string;
  fromEmail: string;
  replyTo: string;
}

export type ConnectionField = keyof ConnectionDraft;

/** A message per field (an i18n key of `emailMarketing`, or the API's own
 *  message, already translated). */
export type ConnectionErrors = Partial<Record<ConnectionField, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** What the form can tell before asking MillionSend (the API checks it
 *  again). `withKey` is false while only the sender changes. */
export function validateConnection(
  draft: ConnectionDraft,
  withKey: boolean,
): ConnectionErrors {
  const errors: ConnectionErrors = {};
  if (withKey && !/^ms_\S+$/.test(draft.apiKey.trim())) {
    errors.apiKey = "connection.errors.apiKey";
  }
  if (!draft.fromName.trim()) errors.fromName = "connection.errors.fromName";
  else if (/[<>"\r\n]/.test(draft.fromName)) {
    errors.fromName = "connection.errors.fromNameChars";
  }
  if (!EMAIL.test(draft.fromEmail.trim())) {
    errors.fromEmail = "connection.errors.email";
  }
  if (draft.replyTo.trim() && !EMAIL.test(draft.replyTo.trim())) {
    errors.replyTo = "connection.errors.email";
  }
  return errors;
}

export interface ConnectionFailure {
  /** Shown under the field it is about. */
  fields: ConnectionErrors;
  /** The domains that can send, when the sender's cannot. */
  sendingDomains: string[] | null;
}

/** A refusal the form shows in place; `null` for one it leaves to a toast. */
export function connectionFailure(error: unknown): ConnectionFailure | null {
  if (!(error instanceof AppError)) return null;
  switch (error.code) {
    case ErrorCodes.EMAIL_PROVIDER_KEY_INVALID:
      return { fields: { apiKey: error.message }, sendingDomains: null };
    case ErrorCodes.EMAIL_PROVIDER_DOMAIN_NOT_VERIFIED: {
      const domains = (error.details as Partial<EmailDomainNotVerifiedDetails>)
        ?.sendingDomains;
      return {
        fields: { fromEmail: error.message },
        sendingDomains: Array.isArray(domains) ? domains : [],
      };
    }
    case ErrorCodes.VALIDATION_ERROR: {
      const fieldErrors =
        (error.details as Partial<ValidationErrorDetails> | undefined)
          ?.fieldErrors ?? {};
      const fields: ConnectionErrors = {};
      for (const field of ["apiKey", "fromName", "fromEmail", "replyTo"] as const) {
        const message = fieldErrors[field]?.[0];
        if (message) fields[field] = message;
      }
      return Object.keys(fields).length > 0
        ? { fields, sendingDomains: null }
        : null;
    }
    default:
      return null;
  }
}

/** `ms_••••1a2b`: all that is ever shown of a saved key. */
export const maskedKey = (last4: string) => `ms_••••${last4}`;

/** A daily limit the API refused, said on its field: above the plan (with
 *  the plan's limit), or not valid (the API's own message). `null` for a
 *  refusal a toast says. */
export function dailyLimitFailure(
  error: unknown,
): { max: number } | { message: string } | null {
  if (!(error instanceof AppError)) return null;
  if (error.code === ErrorCodes.EMAIL_DAILY_LIMIT_ABOVE_PLAN) {
    const max = (error.details as Partial<EmailDailyLimitAbovePlanDetails> | undefined)?.max;
    return { max: typeof max === "number" ? max : 0 };
  }
  if (error.code === ErrorCodes.VALIDATION_ERROR) {
    const message = (error.details as Partial<ValidationErrorDetails> | undefined)
      ?.fieldErrors?.dailyLimit?.[0];
    return message ? { message } : null;
  }
  return null;
}
