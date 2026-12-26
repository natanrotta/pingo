import { Router } from "express";
import { container } from "tsyringe";
import { z } from "zod";
import {
  asyncHandler,
  authMiddleware,
  validateRequest,
} from "@core/http/middlewares";
import { UuidParamSchema } from "@shared/dto/common.dto";
import {
  CreateAccountWebhookDTOSchema,
  EventOperationsQuerySchema,
  TestAccountWebhookDTOSchema,
  UpdateAccountWebhookDTOSchema,
} from "@modules/webhooks/application/dto/account-webhook.dto";
import { AccountWebhookController } from "../controller/account-webhook.controller";
import { webhookTestRateLimit } from "../middleware/webhook-test-rate-limit.middleware";

const accountWebhookRoutes = Router();
const controller = container.resolve(AccountWebhookController);

accountWebhookRoutes.use(authMiddleware());

accountWebhookRoutes.get(
  "/operations",
  validateRequest({
    query: EventOperationsQuerySchema,
  }),
  asyncHandler(controller.operations.bind(controller)),
);
accountWebhookRoutes.get("/", asyncHandler(controller.list.bind(controller)));
accountWebhookRoutes.post(
  "/",
  validateRequest({ body: CreateAccountWebhookDTOSchema }),
  asyncHandler(controller.create.bind(controller)),
);
accountWebhookRoutes.patch(
  "/:id",
  validateRequest({
    params: UuidParamSchema,
    body: UpdateAccountWebhookDTOSchema,
  }),
  asyncHandler(controller.update.bind(controller)),
);
accountWebhookRoutes.delete(
  "/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.delete.bind(controller)),
);
// Posts to the customer's URL now: the limits of a device's test.
accountWebhookRoutes.post(
  "/:id/test",
  validateRequest({
    params: UuidParamSchema,
    body: TestAccountWebhookDTOSchema,
  }),
  ...webhookTestRateLimit,
  asyncHandler(controller.test.bind(controller)),
);
accountWebhookRoutes.get(
  "/:id/deliveries",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.listDead.bind(controller)),
);
accountWebhookRoutes.post(
  "/:id/deliveries/resend",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(controller.resend.bind(controller)),
);
accountWebhookRoutes.post(
  "/:id/deliveries/:deliveryId/resend",
  validateRequest({
    params: UuidParamSchema.extend({ deliveryId: z.string().uuid() }),
  }),
  asyncHandler(controller.resend.bind(controller)),
);

export { accountWebhookRoutes };
