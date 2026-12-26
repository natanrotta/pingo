import { bulkRoutes } from "@modules/bulk/infrastructure/bulk.routes";
import { actionPermissions } from "./action-permissions";
import { channelPermissions } from "./channel-permissions";
import { platformRoutes } from "@modules/platform/infrastructure/platform.routes";
import { channelAccess } from "../middlewares/channel-access";
import { teamRoutes } from "@modules/team/infrastructure/team.routes";
import { activeAccount, requireFeature } from "../middlewares/account-access";
import { Router } from "express";
import { env } from "@core/config";
import { authRoutes } from "@modules/auth/infrastructure/route/auth.routes";
import { devRoutes } from "@modules/auth/infrastructure/route/dev.routes";
import { developerRoutes } from "@modules/public-api/infrastructure/route/developer.routes";
import { accountRoutes } from "@modules/account/infrastructure/route/account.routes";
import { aiActionsRoutes } from "@modules/ai-actions/infrastructure/route/ai-actions.routes";
import { oauthRoutes } from "@modules/oauth/infrastructure/route/oauth.routes";
import { contactImportRoutes } from "@modules/contacts/infrastructure/route/contact-imports.routes";
import { customFieldTemplateRoutes } from "@modules/custom-fields/infrastructure/route/custom-field-templates.routes";
import {
  contactCustomFieldRoutes,
  dealCustomFieldRoutes,
} from "@modules/custom-fields/infrastructure/route/record-custom-fields.routes";
import { contactRoutes } from "@modules/contacts/infrastructure/route/contacts.routes";
import { tagRoutes } from "@modules/contacts/infrastructure/route/tags.routes";
import { emailMarketingRoutes } from "@modules/email-marketing/infrastructure/route/email-marketing.routes";
import { deviceRoutes } from "@modules/devices/infrastructure/route/device.routes";
import { historySyncRoutes } from "@modules/devices/infrastructure/route/history-sync.routes";
import { conversationRoutes } from "@modules/conversations/infrastructure/route/conversation.routes";
import { accountWebhookRoutes } from "@modules/webhooks/infrastructure/route/account-webhook.routes";
import { webhookDeliveryRoutes } from "@modules/webhooks/infrastructure/route/webhook-delivery.routes";
import { officialRoutes } from "@modules/whatsapp-official/infrastructure/route/official.routes";
import { instagramRoutes } from "@modules/instagram/infrastructure/route/instagram.routes";
import { messageRoutes } from "@modules/messaging/infrastructure/route/message.routes";
import { liveEventsRoutes } from "@modules/events/infrastructure/route/live-events.routes";
import { pipelineRoutes } from "@modules/pipeline/infrastructure/route/pipeline.routes";
import { getGatewayHealth } from "@modules/devices/infrastructure/health/gateway-health";
import { authMiddleware, userRateLimit } from "../middlewares";
import { logger } from "../logger";
import { container, DI_TOKENS } from "@core/container";

const router = Router();

// Resolved once from the container. The CI stamps APP_VERSION (the git sha)
// into the image; the deploy workflow reads this back to confirm the expected
// version actually went live ("unknown" when built outside the CI).
const apiVersion = container.resolve<string>(DI_TOKENS.ApiVersion);

// Unauthenticated health probe. Reflects PROCESS health: 200 whenever the API
// is serving. The gateway block (when WhatsApp is on) reports how many devices
// are connected as INFORMATION: a disconnected one does NOT flip this to 503.
// Container liveness is the separate always-200 `/healthz`.
router.get("/health", async (_req, res) => {
  const gateway = await getGatewayHealth();
  return res.status(200).json({
    ok: true,
    version: apiVersion,
    uptimeSeconds: Math.round(process.uptime()),
    ...(gateway ? { gateway } : {}),
  });
});

router.use("/auth", authRoutes);
router.use("/team", teamRoutes);
router.use("/platform/modules", platformRoutes);

// Passwordless local login. Both conditions are required: NODE_ENV defaults to
// "local", so relying on it alone would fail open on a misconfigured host.
if (env.NODE_ENV === "local" && env.DEV_QUICK_LOGIN_ENABLED) {
  router.use("/dev", devRoutes);
  logger.warn(
    "[DEV] Quick login enabled: GET /api/dev/users, POST /api/dev/impersonate",
  );
}

router.use(authMiddleware(), userRateLimit, activeAccount);
router.use((req, res, next) =>
  /^\/(events|devices|chats|scheduled-messages|media)(\/|$)/i.test(req.path)
    ? channelAccess(req, res, next)
    : next(),
);
router.use(channelPermissions);
router.use(actionPermissions);
router.use(
  ["/chats/:id/scheduled-messages", "/scheduled-messages"],
  requireFeature("SCHEDULED_MESSAGES"),
);
router.use(
  ["/chats", "/media", "/devices/:id/chats", "/devices/:id/messages"],
  requireFeature("INBOX"),
);
router.use(
  ["/official/templates", "/official/devices/:id/templates"],
  requireFeature("TEMPLATES"),
);
router.use(
  ["/history-syncs", "/devices/:id/history-sync", "/devices/:id/messages"],
  requireFeature("WHATSAPP_QR"),
);
router.use("/pipeline/webhooks", requireFeature("PIPELINE_WEBHOOKS"));

// Account settings (API-token generation) — auth-guarded inside account.routes.
router.use("/account", requireFeature("PUBLIC_API", true), accountRoutes);
router.use(
  "/account-webhooks",
  requireFeature("DEVICE_WEBHOOKS", true),
  accountWebhookRoutes,
);
router.use("/ai", requireFeature("AI_ACTIONS"), aiActionsRoutes);
// The reference of the MCP server, for the "API e MCP" page.
router.use("/developer", requireFeature("PUBLIC_API"), developerRoutes);
// The consent screen and the authorizations given; the protocol endpoints
// themselves are mounted at the root, in app.ts.
router.use("/oauth", requireFeature("MCP"), oauthRoutes);
router.use(
  "/contacts/imports",
  requireFeature("CONTACT_IMPORTS"),
  contactImportRoutes,
);
router.use(
  "/contacts/:id/custom-fields",
  requireFeature("CONTACTS"),
  contactCustomFieldRoutes,
);
router.use("/contacts", requireFeature("CONTACTS"), contactRoutes);
// Whoever fills a contact or a deal writes its templates too.
router.use(
  "/custom-fields/templates",
  requireFeature(["CONTACTS", "PIPELINE"]),
  customFieldTemplateRoutes,
);
router.use(
  "/tags",
  (req, res, next) => {
    if (req.method === "GET" && req.auth.active?.tagOptions) return next();
    return requireFeature("TAGS")(req, res, next);
  },
  tagRoutes,
);
router.use(
  "/email-marketing",
  requireFeature("EMAIL_MARKETING"),
  emailMarketingRoutes,
);
router.use(
  "/pipeline/deals/:id/custom-fields",
  requireFeature("PIPELINE"),
  dealCustomFieldRoutes,
);
router.use("/pipeline", requireFeature("PIPELINE"), pipelineRoutes);

// WhatsApp. Every router guards its own routes with the session. The last four
// hold paths under both /devices/:id and elsewhere, so they mount at the root.
router.use("/bulk-operations", bulkRoutes);
router.use("/events", liveEventsRoutes);
router.use(
  "/devices",
  (req, res, next) => {
    const inboxPath = /^\/[^/]+\/(chats|messages)(\/|$)/i.test(req.path);
    if (inboxPath) return next();
    if (
      req.method === "GET" &&
      req.path === "/" &&
      req.auth.active?.features.includes("INBOX")
    )
      return next();
    return requireFeature("DEVICES", req.method !== "GET")(req, res, next);
  },
  deviceRoutes,
);
router.use("/official", requireFeature("WHATSAPP_OFFICIAL"), officialRoutes);
router.use("/instagram", requireFeature("INSTAGRAM"), instagramRoutes);
router.use(conversationRoutes);
router.use(webhookDeliveryRoutes);
router.use(historySyncRoutes);
// Last: its guard applies to every path that reaches it.
router.use(messageRoutes);

export { router };
