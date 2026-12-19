import { warmCounter } from "@core/http/middlewares/warm-counter";
import type { Request, RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { createRateLimitStore } from "@core/http/middlewares/rate-limit-store";
import { ErrorCodes } from "@shared/error";
import { i18n } from "@shared/i18n";

/** A limiter per account. Keyed by the session, so it comes after
 *  `authMiddleware`, and after the validation of the request, so a refused
 *  one spends nothing. Fail-open, like every other limiter: MillionSend's own
 *  limits still hold. */
function perAccount(prefix: string, max: number): RequestHandler {
  return limiter(prefix, max, (req) => req.auth.accountId);
}

function limiter(
  prefix: string,
  max: number,
  keyGenerator: (req: Request) => string,
): RequestHandler {
  return rateLimit({
    windowMs: 60 * 1000,
    max,
    store: warmCounter(createRateLimitStore(prefix)),
    passOnStoreError: false,
    keyGenerator,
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

/** The tracking card reads the domain from MillionSend ("Verificar"): 30 a
 *  minute per account. */
export const emailTrackingReadRateLimit = perAccount("email-tracking", 30);

/** Writing a campaign (create, edit), the audience preview and the split of
 *  a test each read up to 10 000 contacts: 20 a minute per account. */
export const emailCampaignWriteRateLimit = perAccount(
  "email-campaign-write",
  20,
);

const byIp = (req: Request): string => req.ip ?? "unknown";

/** The unsubscribe page (GET), per IP (no session): 30 a minute is far more
 *  than a person opening it. */
export const emailUnsubscribePageRateLimit = limiter(
  "email-unsubscribe-page",
  30,
  byIp,
);

/** The unsubscribe itself (POST): a mail provider's one-click comes from a
 *  few shared IPs (Gmail, Yahoo) for every recipient at once, so the ceiling
 *  is high; the HMAC token is the protection (a guess never verifies). */
export const emailUnsubscribeOneClickRateLimit = limiter(
  "email-unsubscribe-post",
  600,
  byIp,
);

/** MillionSend delivers at most 50 events a second to one endpoint. */
export const EMAIL_WEBHOOK_MAX_PER_MINUTE = 3000;

/** Per IP, across every connection id: MillionSend's few sending IPs carry
 *  the events of every Pingo account at once, so the ceiling is two
 *  endpoints' worth; a stranger spraying made-up connection ids is stopped
 *  here before any lookup. */
export const EMAIL_WEBHOOK_MAX_PER_IP_PER_MINUTE =
  2 * EMAIL_WEBHOOK_MAX_PER_MINUTE;

/** A bare 429 with `Retry-After`: MillionSend waits that long and delivers
 *  again, without counting it as an attempt. Before the body is read. */
function webhookLimiter(
  prefix: string,
  max: number,
  keyGenerator: (req: Request) => string,
): RequestHandler {
  return rateLimit({
    windowMs: 60 * 1000,
    max,
    store: warmCounter(createRateLimitStore(prefix)),
    passOnStoreError: false,
    keyGenerator,
    handler: (_req, res) => {
      res.sendStatus(429);
    },
    standardHeaders: true,
    legacyHeaders: false,
    validate: { ip: false, keyGeneratorIpFallback: false },
  });
}

/** MillionSend's webhook, per IP: the first limiter of the route. */
export function emailWebhookIpRateLimitOf(max: number): RequestHandler {
  return webhookLimiter("email-webhook-ip", max, byIp);
}

/** MillionSend's webhook, per connection (the id in its URL) AND per IP: it
 *  runs before the signature is checked, so a stranger who learns a
 *  connection's URL only spends their own address's budget, never
 *  MillionSend's. */
export function emailWebhookRateLimitOf(max: number): RequestHandler {
  return webhookLimiter(
    "email-webhook",
    max,
    (req) => `${String(req.params["connectionId"] ?? "")}:${byIp(req)}`,
  );
}

export const emailWebhookIpRateLimit = emailWebhookIpRateLimitOf(
  EMAIL_WEBHOOK_MAX_PER_IP_PER_MINUTE,
);

export const emailWebhookRateLimit = emailWebhookRateLimitOf(
  EMAIL_WEBHOOK_MAX_PER_MINUTE,
);
