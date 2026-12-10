import express, { type Request, type RequestHandler } from "express";
import rateLimit from "express-rate-limit";
import { keepBodyOutOfLogs } from "@core/http/logger";
import { isWebhookPublicId } from "@modules/pipeline/application/service/pipeline-webhook-key.generator";
import { createRateLimitStore } from "@core/http/middlewares/rate-limit-store";
import { pipelineWebhookPayloadInvalid } from "@modules/pipeline/domain/value-object/pipeline-errors";
import { ErrorCodes } from "@shared/error";
import { i18n } from "@shared/i18n";

/** Per IP, across every webhook: only a flood guard. The integrators (Zapier,
 *  Make, n8n, a form builder) send the leads of many accounts from a few
 *  shared addresses, so the real throttle is the one per webhook. */
export const PIPELINE_WEBHOOK_MAX_PER_IP_PER_MINUTE = 3_000;
/** Per webhook, whoever sends: two leads a second for a whole minute is far
 *  past a form's traffic, and caps what one leaked URL can create. */
export const PIPELINE_WEBHOOK_MAX_PER_MINUTE = 120;
/** A lead is a few fields; a form builder may send its whole submission. */
export const PIPELINE_WEBHOOK_MAX_BODY = "64kb";

function limiter(
  prefix: string,
  max: number,
  keyGenerator: (req: Request) => string,
): RequestHandler {
  return rateLimit({
    windowMs: 60 * 1000,
    max,
    store: createRateLimitStore(prefix),
    passOnStoreError: true,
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

/** The first limiter of the route, before any lookup. */
export const pipelineWebhookIpRateLimit = limiter(
  "pipeline-webhook-ip",
  PIPELINE_WEBHOOK_MAX_PER_IP_PER_MINUTE,
  (req) => req.ip ?? "unknown",
);

/** Then per public id, before the body is read. Whatever is not a public id
 *  shares one key, so random paths make no keys in the store. */
export const pipelineWebhookRateLimitKey = (req: Request): string => {
  const publicId = String(req.params["publicId"] ?? "");
  return isWebhookPublicId(publicId) ? publicId : "invalid";
};

export const pipelineWebhookRateLimit = limiter(
  "pipeline-webhook",
  PIPELINE_WEBHOOK_MAX_PER_MINUTE,
  pipelineWebhookRateLimitKey,
);

/** The body is a lead's personal data in keys nobody knows: none of it
 *  reaches a log. First, so even a refusal logs nothing of it. */
export const pipelineWebhookPrivateBody: RequestHandler = (req, _res, next) => {
  keepBodyOutOfLogs(req);
  next();
};

const json = express.json({
  limit: PIPELINE_WEBHOOK_MAX_BODY,
  // Some senders label JSON as text: whatever the type, it must parse.
  type: () => true,
});

/** The JSON body, up to 64 KB. One that does not parse, or is too large, is
 *  422 `PIPELINE_WEBHOOK_PAYLOAD_INVALID` through the error handler (never
 *  the parser's own error, whose message may quote the body). */
export const readPipelineWebhookBody: RequestHandler = (req, res, next) => {
  json(req, res, (error?: unknown) =>
    error === undefined ? next() : next(pipelineWebhookPayloadInvalid()),
  );
};
