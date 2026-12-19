import { warmCounter } from "@core/http/middlewares/warm-counter";
import type { RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { createRateLimitStore } from "@core/http/middlewares/rate-limit-store";
import { ErrorCodes } from "@shared/error";
import { i18n } from "@shared/i18n";

const limit = (prefix: string, windowMs: number, max: number): RequestHandler =>
  rateLimit({
    windowMs,
    max,
    store: warmCounter(createRateLimitStore(prefix)),
    // Fail-open, like every other limiter: the code still has its own wait
    // between sends and its own count of attempts, both in the database.
    passOnStoreError: false,
    keyGenerator: (req) => req.auth.accountId,
    handler: (req, res) => {
      const message = i18n.t(`errors:${ErrorCodes.RATE_LIMIT}`, {
        lng: req.locale || "pt-BR",
      });
      res.status(429).json({
        ok: false,
        error: { message, code: ErrorCodes.RATE_LIMIT },
      });
    },
    standardHeaders: true,
    legacyHeaders: false,
    validate: { ip: false, keyGeneratorIpFallback: false },
  });

const HOUR_MS = 60 * 60_000;

/**
 * Sending a code makes the notifier write to a number the user typed: an
 * account must not turn it into messages to strangers. 5 an hour is plenty for
 * somebody who mistyped their own number. Keyed by the session, so it comes
 * after `authMiddleware`, and after the validation, so a refused request
 * spends nothing.
 */
export const noticeCodeSendRateLimit = limit("ai-notice-code", HOUR_MS, 5);

/** Guessing a code: each code already dies after a few wrong tries; this
 *  bounds the tries across codes. */
export const noticeCodeConfirmRateLimit = limit(
  "ai-notice-confirm",
  HOUR_MS,
  20,
);
