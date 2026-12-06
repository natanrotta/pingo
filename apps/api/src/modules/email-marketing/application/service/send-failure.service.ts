import type { EmailProviderRejectedDetails } from "@pingo/shared-types";
import { AppError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/** What a refused or failed send means for the send job. */
export type SendFailure =
  /** 401: the key is refused. */
  | { kind: "key_invalid" }
  /** 403: MillionSend stopped the account's sends. */
  | { kind: "account_paused"; reason: string }
  /** 429 `daily_quota_exceeded`: nothing more today. */
  | { kind: "quota_exhausted" }
  /** Any other 429: nothing more this round. */
  | { kind: "rate_limited" }
  /** 422 `all_recipients_suppressed`. */
  | { kind: "suppressed" }
  /** Any other refusal of this one e-mail. */
  | { kind: "rejected"; reason: string }
  /** 5xx, a timeout, an unreadable answer: it may have left, so it is sent
   *  again with the same idempotency key. */
  | { kind: "unavailable" };

const isRejectedDetails = (
  details: unknown,
): details is EmailProviderRejectedDetails =>
  typeof details === "object" &&
  details !== null &&
  typeof (details as { reason?: unknown }).reason === "string" &&
  typeof (details as { status?: unknown }).status === "number";

/** Reads what the provider threw (`IEmailCampaignProvider`'s errors). */
export function sendFailureOf(error: unknown): SendFailure {
  if (!(error instanceof AppError)) return { kind: "unavailable" };
  if (error.code === ErrorCodes.EMAIL_PROVIDER_KEY_INVALID) {
    return { kind: "key_invalid" };
  }
  if (
    error.code !== ErrorCodes.EMAIL_PROVIDER_REJECTED ||
    !isRejectedDetails(error.details)
  ) {
    return { kind: "unavailable" };
  }
  const { reason, status } = error.details;
  if (reason === "daily_quota_exceeded") return { kind: "quota_exhausted" };
  if (status === 429) return { kind: "rate_limited" };
  if (reason === "all_recipients_suppressed") return { kind: "suppressed" };
  if (status === 403) return { kind: "account_paused", reason };
  return { kind: "rejected", reason };
}
