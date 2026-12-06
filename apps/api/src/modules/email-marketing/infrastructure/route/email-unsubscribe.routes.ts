import express, { Router } from "express";
import { z } from "zod";
import { asyncHandler, validateRequest } from "@core/http/middlewares";
import { EmailUnsubscribeController } from "../controller/email-unsubscribe.controller";
import {
  emailUnsubscribeOneClickRateLimit,
  emailUnsubscribePageRateLimit,
} from "../middleware/email-rate-limit.middleware";

const TokenParamSchema = z.object({ token: z.string().min(3).max(200) });

/**
 * The unsubscribe link of every campaign e-mail (`/api/email/unsubscribe`):
 * public, with no session and no CSRF token (mounted before both in
 * `app.ts`); the token is the server's signature of the recipient. Limited
 * per IP: the page tightly, the POST loosely (a mail provider's one-click
 * comes from a few shared IPs). A one-click POST sends a form body.
 */
const emailUnsubscribeRoutes = Router();
const controller = new EmailUnsubscribeController();

emailUnsubscribeRoutes.use(
  express.urlencoded({ extended: false, limit: "1kb" }),
);
emailUnsubscribeRoutes.get(
  "/:token",
  emailUnsubscribePageRateLimit,
  validateRequest({ params: TokenParamSchema }),
  asyncHandler(controller.page.bind(controller)),
);
emailUnsubscribeRoutes.post(
  "/:token",
  emailUnsubscribeOneClickRateLimit,
  validateRequest({ params: TokenParamSchema }),
  asyncHandler(controller.unsubscribe.bind(controller)),
);

export { emailUnsubscribeRoutes };
