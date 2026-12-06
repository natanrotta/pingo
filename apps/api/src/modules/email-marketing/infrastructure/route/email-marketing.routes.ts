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
  CreateEmailCampaignDTOSchema,
  EmailAbTakenDTOSchema,
  ListEmailCampaignsQuerySchema,
  ListEmailRecipientsQuerySchema,
  PreviewEmailAudienceDTOSchema,
  RenameEmailAbTestDTOSchema,
  ScheduleEmailCampaignDTOSchema,
  SplitEmailAbTestDTOSchema,
  UpdateEmailCampaignDTOSchema,
} from "@modules/email-marketing/application/dto/email-campaign.dto";
import {
  CreateEmailTemplateDTOSchema,
  UpdateEmailTemplateDTOSchema,
} from "@modules/email-marketing/application/dto/email-template.dto";
import { UuidParamSchema } from "@shared/dto/common.dto";
import { EmailAbTestsController } from "../controller/email-ab-tests.controller";
import { EmailCampaignsController } from "../controller/email-campaigns.controller";
import { EmailConnectionController } from "../controller/email-connection.controller";
import { EmailTemplatesController } from "../controller/email-templates.controller";
import {
  emailCampaignWriteRateLimit,
  emailConnectionRateLimit,
  emailTestSendRateLimit,
  emailTrackingReadRateLimit,
} from "../middleware/email-rate-limit.middleware";

/** A template carries up to 512 KB of HTML, escaped in JSON. Parsed here,
 *  after the session is checked, and only for the two routes that take one:
 *  `app.ts` leaves their body unparsed (`isEmailTemplateWrite`). */
const templateBody = express.json({ limit: "1mb" });

const emailMarketingRoutes = Router();
const connection = container.resolve(EmailConnectionController);
const templates = container.resolve(EmailTemplatesController);
const campaigns = container.resolve(EmailCampaignsController);
const abTests = container.resolve(EmailAbTestsController);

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
emailMarketingRoutes.post(
  "/connection/webhook",
  // A new webhook at MillionSend, with the stored key.
  emailConnectionRateLimit,
  asyncHandler(connection.registerWebhook.bind(connection)),
);
emailMarketingRoutes.get(
  "/connection/tracking",
  // Each read asks MillionSend for the domain.
  emailTrackingReadRateLimit,
  asyncHandler(connection.tracking.bind(connection)),
);
emailMarketingRoutes.post(
  "/connection/tracking",
  emailConnectionRateLimit,
  asyncHandler(connection.enableTracking.bind(connection)),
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

emailMarketingRoutes.get(
  "/quota",
  asyncHandler(campaigns.quota.bind(campaigns)),
);
emailMarketingRoutes.get(
  "/campaigns",
  validateRequest({ query: ListEmailCampaignsQuerySchema }),
  asyncHandler(campaigns.list.bind(campaigns)),
);
emailMarketingRoutes.post(
  "/campaigns",
  validateRequest({ body: CreateEmailCampaignDTOSchema }),
  emailCampaignWriteRateLimit,
  asyncHandler(campaigns.create.bind(campaigns)),
);
// Before `/campaigns/:id`: "audience" is not an id.
emailMarketingRoutes.post(
  "/campaigns/audience",
  validateRequest({ body: PreviewEmailAudienceDTOSchema }),
  emailCampaignWriteRateLimit,
  asyncHandler(campaigns.preview.bind(campaigns)),
);
emailMarketingRoutes.get(
  "/campaigns/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(campaigns.get.bind(campaigns)),
);
emailMarketingRoutes.patch(
  "/campaigns/:id",
  validateRequest({
    params: UuidParamSchema,
    body: UpdateEmailCampaignDTOSchema,
  }),
  emailCampaignWriteRateLimit,
  asyncHandler(campaigns.update.bind(campaigns)),
);
emailMarketingRoutes.get(
  "/campaigns/:id/recipients",
  validateRequest({
    params: UuidParamSchema,
    query: ListEmailRecipientsQuerySchema,
  }),
  asyncHandler(campaigns.recipients.bind(campaigns)),
);
emailMarketingRoutes.post(
  "/campaigns/:id/schedule",
  validateRequest({
    params: UuidParamSchema,
    body: ScheduleEmailCampaignDTOSchema,
  }),
  asyncHandler(campaigns.schedule.bind(campaigns)),
);
for (const action of [
  "start",
  "unschedule",
  "pause",
  "resume",
  "cancel",
] as const) {
  emailMarketingRoutes.post(
    `/campaigns/:id/${action}`,
    validateRequest({ params: UuidParamSchema }),
    asyncHandler(campaigns[action].bind(campaigns)),
  );
}

emailMarketingRoutes.get("/ab-tests", asyncHandler(abTests.list.bind(abTests)));
emailMarketingRoutes.patch(
  "/ab-tests/:id",
  validateRequest({
    params: UuidParamSchema,
    body: RenameEmailAbTestDTOSchema,
  }),
  asyncHandler(abTests.rename.bind(abTests)),
);
emailMarketingRoutes.post(
  "/ab-tests/:id/split",
  validateRequest({ params: UuidParamSchema, body: SplitEmailAbTestDTOSchema }),
  emailCampaignWriteRateLimit,
  asyncHandler(abTests.split.bind(abTests)),
);
emailMarketingRoutes.post(
  "/ab-tests/:id/taken",
  validateRequest({ params: UuidParamSchema, body: EmailAbTakenDTOSchema }),
  asyncHandler(abTests.taken.bind(abTests)),
);

export { emailMarketingRoutes };
