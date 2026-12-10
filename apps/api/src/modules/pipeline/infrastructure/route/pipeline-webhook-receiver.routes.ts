import { Router } from "express";
import { asyncHandler } from "@core/http/middlewares";
import { httpLogger } from "@core/http/logger";
import { PipelineWebhookReceiverController } from "../controller/pipeline-webhook-receiver.controller";
import {
  pipelineWebhookIpRateLimit,
  pipelineWebhookPrivateBody,
  pipelineWebhookRateLimit,
  readPipelineWebhookBody,
} from "../middleware/pipeline-webhook.middleware";

/** Where a pipeline's inbound webhooks are mounted (`app.ts`). */
export const PIPELINE_WEBHOOK_PATH = "/api/hooks";

/**
 * `POST /api/hooks/:publicId`: public, with no session, no cookie and no CSRF
 * token (mounted before all three and before the 10 KB body parser, in
 * `app.ts`). The public id finds the webhook; its token, when it has one,
 * comes in `Authorization: Bearer` or `?token=` (the query string never
 * reaches a log, and the body neither). Limited per IP, then per webhook,
 * before the body is read.
 */
const pipelineWebhookReceiverRoutes = Router();
const controller = new PipelineWebhookReceiverController();

pipelineWebhookReceiverRoutes.post(
  "/:publicId",
  pipelineWebhookPrivateBody,
  httpLogger,
  pipelineWebhookIpRateLimit,
  pipelineWebhookRateLimit,
  readPipelineWebhookBody,
  asyncHandler(controller.receive.bind(controller)),
);

export { pipelineWebhookReceiverRoutes };
