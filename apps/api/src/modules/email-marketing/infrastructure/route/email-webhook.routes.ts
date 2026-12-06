import { Router, type Request } from "express";
import { asyncHandler } from "@core/http/middlewares";
import { readWebhookBody } from "@core/http/middlewares/meta-webhook-body.middleware";
import {
  EMAIL_WEBHOOK_HINT,
  EmailWebhookController,
} from "../controller/email-webhook.controller";
import {
  emailWebhookIpRateLimit,
  emailWebhookRateLimit,
} from "../middleware/email-rate-limit.middleware";

const emailWebhookRoutes = Router();
const controller = new EmailWebhookController();

/** Signed by Standard Webhooks (or its `svix-` twin): anything else is not
 *  MillionSend's, and is refused before its body is read. */
const isSigned = (req: Request): boolean =>
  Boolean(req.header("webhook-signature") ?? req.header("svix-signature"));

// Mounted before the global limiter, the body parsers and CSRF (app.ts): the
// signature is over the raw bytes, and MillionSend has no session.
emailWebhookRoutes.post(
  "/:connectionId",
  emailWebhookIpRateLimit,
  emailWebhookRateLimit,
  readWebhookBody({
    limit: "256kb",
    accepts: isSigned,
    hint: EMAIL_WEBHOOK_HINT,
  }),
  asyncHandler(controller.receive.bind(controller)),
);

export { emailWebhookRoutes };
