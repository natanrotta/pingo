import type { RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { createRateLimitStore } from "@core/http/middlewares/rate-limit-store";
import { ErrorCodes } from "@shared/error";
import { i18n } from "@shared/i18n";

/** A limiter per account. Keyed by the session, so it comes after
 *  `authMiddleware`, and after the validation of the request, so a refused
 *  one spends nothing. Fail-open, like every other limiter: MillionSend's own
 *  limits still hold. */
function perAccount(prefix: string, max: number): RequestHandler {
  return rateLimit({
    windowMs: 60 * 1000,
    max,
    store: createRateLimitStore(prefix),
    passOnStoreError: true,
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
}

/** "Enviar teste para mim" spends the account's MillionSend quota: 5 a minute
 *  per account is plenty to try a template. */
export const emailTestSendRateLimit = perAccount("email-test", 5);

/** Saving the key and "Testar conexão" each call MillionSend with a key: 10
 *  a minute per account keeps the dashboard from being a key-guessing oracle
 *  or a way to hammer MillionSend. */
export const emailConnectionRateLimit = perAccount("email-connection", 10);
