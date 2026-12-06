import express, { Router } from "express";
import { container } from "tsyringe";
import {
  asyncHandler,
  authMiddleware,
  validateRequest,
} from "@core/http/middlewares";
import {
  SaveEmailConnectionDTOSchema,
  UpdateEmailSenderDTOSchema,
} from "@modules/email-marketing/application/dto/email-connection.dto";
import {
  CreateEmailTemplateDTOSchema,
  UpdateEmailTemplateDTOSchema,
} from "@modules/email-marketing/application/dto/email-template.dto";
import { UuidParamSchema } from "@shared/dto/common.dto";
import { EmailConnectionController } from "../controller/email-connection.controller";
import { EmailTemplatesController } from "../controller/email-templates.controller";
import {
  emailConnectionRateLimit,
  emailTestSendRateLimit,
} from "../middleware/email-rate-limit.middleware";

/** A template carries up to 512 KB of HTML, escaped in JSON. Parsed here,
 *  after the session is checked, and only for the two routes that take one:
 *  `app.ts` leaves their body unparsed (`isEmailTemplateWrite`). */
const templateBody = express.json({ limit: "1mb" });

const emailMarketingRoutes = Router();
const connection = container.resolve(EmailConnectionController);
const templates = container.resolve(EmailTemplatesController);

emailMarketingRoutes.use(authMiddleware());

emailMarketingRoutes.get(
  "/connection",
  asyncHandler(connection.get.bind(connection)),
);
emailMarketingRoutes.put(
  "/connection",
  validateRequest({ body: SaveEmailConnectionDTOSchema }),
  emailConnectionRateLimit,
  asyncHandler(connection.save.bind(connection)),
);
emailMarketingRoutes.patch(
  "/connection",
  validateRequest({ body: UpdateEmailSenderDTOSchema }),
  // A new domain is checked with MillionSend, with the stored key.
  emailConnectionRateLimit,
  asyncHandler(connection.updateSender.bind(connection)),
);
emailMarketingRoutes.post(
  "/connection/test",
  emailConnectionRateLimit,
  asyncHandler(connection.test.bind(connection)),
);
emailMarketingRoutes.delete(
  "/connection",
  asyncHandler(connection.disconnect.bind(connection)),
);

emailMarketingRoutes.get(
  "/templates",
  asyncHandler(templates.list.bind(templates)),
);
emailMarketingRoutes.post(
  "/templates",
  templateBody,
  validateRequest({ body: CreateEmailTemplateDTOSchema }),
  asyncHandler(templates.create.bind(templates)),
);
emailMarketingRoutes.get(
  "/templates/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(templates.get.bind(templates)),
);
emailMarketingRoutes.patch(
  "/templates/:id",
  templateBody,
  validateRequest({
    params: UuidParamSchema,
    body: UpdateEmailTemplateDTOSchema,
  }),
  asyncHandler(templates.update.bind(templates)),
);
emailMarketingRoutes.delete(
  "/templates/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(templates.delete.bind(templates)),
);
emailMarketingRoutes.post(
  "/templates/:id/test",
  validateRequest({ params: UuidParamSchema }),
  emailTestSendRateLimit,
  asyncHandler(templates.sendTest.bind(templates)),
);

export { emailMarketingRoutes };
