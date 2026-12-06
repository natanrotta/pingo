import {
  emailKeyInvalid,
  emailKeyUnreadable,
  emailProviderRejected,
  emailProviderUnavailable,
} from "./email-errors";
import { sendFailureOf } from "./send-failure.service";

describe("sendFailureOf", () => {
  it.each([
    [emailKeyInvalid(), { kind: "key_invalid" }],
    [
      emailProviderRejected("daily_quota_exceeded", 429),
      { kind: "quota_exhausted" },
    ],
    [
      emailProviderRejected("rate_limit_exceeded", 429),
      { kind: "rate_limited" },
    ],
    [emailProviderRejected("http_429", 429), { kind: "rate_limited" }],
    [
      emailProviderRejected("all_recipients_suppressed", 422),
      { kind: "suppressed" },
    ],
    [
      emailProviderRejected("deliverability_paused", 403),
      { kind: "account_paused", reason: "deliverability_paused" },
    ],
    [
      emailProviderRejected("validation_error", 422),
      { kind: "rejected", reason: "validation_error" },
    ],
    [emailProviderUnavailable(), { kind: "unavailable" }],
    [emailKeyUnreadable(), { kind: "unavailable" }],
    [new TypeError("fetch failed"), { kind: "unavailable" }],
  ])("%s", (error, expected) => {
    expect(sendFailureOf(error)).toEqual(expected);
  });
});
