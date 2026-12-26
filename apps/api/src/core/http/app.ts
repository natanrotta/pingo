import { operationMetrics } from "./operation-metrics";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import rateLimit from "express-rate-limit";
import { env } from "../config";
import { httpLogger } from "./logger";
import {
  errorHandlerMiddleware,
  localeMiddleware,
  csrfProtection,
} from "./middlewares";
import { createRateLimitStore } from "./middlewares/rate-limit-store";
import { CUSTOM_FIELD_BODIES } from "./custom-field-bodies";
import { isEmailTemplateWrite } from "./email-template-body";
import { router } from "./routes";
import { mcpRoutes } from "@modules/public-api/infrastructure/route/mcp.routes";
import { oauthProtocolRoutes } from "@modules/oauth/infrastructure/route/oauth.routes";
import { officialWebhookRoutes } from "@modules/whatsapp-official/infrastructure/route/official-webhook.routes";
import { instagramWebhookRoutes } from "@modules/instagram/infrastructure/route/instagram-webhook.routes";
import { publicApiRoutes } from "@modules/public-api/infrastructure/route/public-api.routes";
import { EMAIL_UNSUBSCRIBE_PATH } from "@modules/email-marketing/infrastructure/provider/hmac-unsubscribe-links.provider";
import { emailUnsubscribeRoutes } from "@modules/email-marketing/infrastructure/route/email-unsubscribe.routes";
import { EMAIL_WEBHOOK_PATH } from "@modules/email-marketing/infrastructure/provider/public-email-webhook-endpoint.provider";
import { emailWebhookRoutes } from "@modules/email-marketing/infrastructure/route/email-webhook.routes";
import {
  PIPELINE_WEBHOOK_PATH,
  pipelineWebhookReceiverRoutes,
} from "@modules/pipeline/infrastructure/route/pipeline-webhook-receiver.routes";
import { expressRequestHandler } from "../service/error-reporter";
import { i18n } from "@shared/i18n";
import { ErrorCodes } from "@shared/error";

const app = express();

app.set("trust proxy", 1);

// Error-reporter request context — FIRST middleware so every breadcrumb and
// metadata entry for the request lifecycle is scoped to this request.
app.use(expressRequestHandler());
app.use(operationMetrics);

// Hardened CSP. API responses are JSON, so script/style execution should
// never happen from an API origin in a normal browser flow.
const cspDirectives = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  objectSrc: ["'none'"],
  frameAncestors: ["'none'"],
  connectSrc: ["'self'"],
  imgSrc: ["'self'", "data:", "https:"],
  styleSrc: ["'self'", "'unsafe-inline'"],
  upgradeInsecureRequests: [],
};

app.use(
  helmet({
    hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
    frameguard: { action: "deny" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    contentSecurityPolicy: { directives: cspDirectives },
  }),
);

app.use(localeMiddleware);

// Before the global limit, the body parsers and the CSRF check: Meta signs the
// raw body, and has no session. See the route for why there is no limit.
if (env.WHATSAPP_OFFICIAL_ENABLED) {
  app.use("/api/webhooks/whatsapp-official", officialWebhookRoutes);
}
if (env.INSTAGRAM_ENABLED) {
  app.use("/api/webhooks/instagram", instagramWebhookRoutes);
}
// MillionSend signs the raw body too (Standard Webhooks), per connection; its
// own limiter answers 429 with Retry-After, which MillionSend honours.
app.use(EMAIL_WEBHOOK_PATH, emailWebhookRoutes);

app.use(
  rateLimit({
    windowMs: env.RATE_LIMIT_GLOBAL_WINDOW_MS,
    max: env.RATE_LIMIT_GLOBAL_MAX,
    store: createRateLimitStore("global"),
    passOnStoreError: true,
    handler: (req, res) => {
      const locale = req.locale || "pt-BR";
      const message = i18n.t(`errors:${ErrorCodes.RATE_LIMIT}`, {
        lng: locale,
      });
      res.status(429).json({
        ok: false,
        error: { message, code: ErrorCodes.RATE_LIMIT },
      });
    },
    standardHeaders: true,
    legacyHeaders: false,
    // Project is behind `app.set("trust proxy", 1)` — opt out of the
    // upstream startup warning. Consistent with every other rate-limit
    // middleware in this codebase.
    validate: { ip: false, keyGeneratorIpFallback: false },
  }),
);

// OAuth's protocol endpoints (`/.well-known/oauth-*`, `/oauth/*`), which agent
// platforms call from anywhere: before the CORS allowlist, the body parsers
// and the CSRF check, because each route brings its own (see the router). They
// never read a cookie. Logged like every route: the query string, where the
// parameters of an authorization request travel, never reaches a log.
app.use(["/.well-known", "/oauth"], httpLogger);
app.use(oauthProtocolRoutes);

const allowedOrigins = env.ALLOWED_ORIGIN.split(",").map((o) => o.trim());

app.use(
  cors({
    origin:
      env.NODE_ENV === "production"
        ? allowedOrigins.filter((o) => o !== "*")
        : allowedOrigins,
    methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "Accept-Language",
      "X-CSRF-Token",
      "X-Account-Id",
      // The sends of the public API and of the dashboard accept this header;
      // browser consumers need it whitelisted for the preflight to pass.
      "Idempotency-Key",
      // The name of an uploaded file, whose body is the file itself.
      "X-File-Name",
    ],
    // The rate limiters send `Retry-After`; cross-origin, the browser hides any
    // response header that is not exposed here, and the web shows the wait.
    exposedHeaders: ["Retry-After"],
    credentials: true,
  }),
);

// The inbound webhooks of the pipelines (`POST /api/hooks/:publicId`), which
// form builders and integrators call from anywhere: before the cookie parser,
// the body parsers and the CSRF check. They never read a cookie; the public id
// (and the optional token) is the credential. The route brings its own access
// log (the query string, where a token may travel, and the body, a lead's
// data, never reach it), its limiters, and its 64 KB JSON parser.
app.use(PIPELINE_WEBHOOK_PATH, pipelineWebhookReceiverRoutes);

app.use(cookieParser());
// A 4096-character message in emoji, plus its envelope, does not fit in 10 KB.
// The default parser below skips a body that was already parsed.
app.use(["/api/v1", "/api/mcp"], express.json({ limit: "64kb" }));
// The same text, sent from the dashboard: the official routes, and the one
// send of any device (`/api/devices/:id/messages`, exactly). The regex leaves
// out every route under `/messages/:messageId`, which keep the 10 KB default.
app.use(
  ["/api/official", /^\/api\/devices\/[^/]+\/messages$/],
  express.json({ limit: "64kb" }),
);
// A campaign's audience may list up to 1000 contact ids (EMAIL_CAMPAIGN_LIMITS).
app.use("/api/email-marketing/campaigns", express.json({ limit: "64kb" }));
// The answers of a contact or a deal, a template of up to 60 fields with their
// options, and the two creations that bring answers along.
app.use(
  [
    /^\/api\/contacts\/bulk\/?$/,
    /^\/api\/pipeline\/pipelines\/[^/]+\/deals\/(?:bulk|import)\/?$/,
    /^\/api\/custom-fields\/templates\/[^/]+\/(?:contacts|deals)\/?$/,
  ],
  express.json({ limit: "256kb" }),
);
app.use(CUSTOM_FIELD_BODIES, express.json({ limit: "256kb" }));
// An e-mail template carries up to 512 KB of HTML: its router parses it with
// a 1 MB limit, after the session is checked. Every other body is 10 KB.
const defaultJson = express.json({ limit: "10kb" });
app.use((req, res, next) =>
  isEmailTemplateWrite(req) ? next() : defaultJson(req, res, next),
);

app.use(httpLogger);

// The token surfaces (Authorization: Bearer pgo_…): REST for integrations and
// MCP for agents. They never read a cookie, so they are CSRF-exempt by
// construction and mounted BEFORE csrfProtection. Each router has its own token
// auth and per-token rate limit, behind helmet, the global limit, CORS and the
// body parsers above.
app.use("/api/v1", publicApiRoutes);
app.use("/api/mcp", mcpRoutes);

// The unsubscribe link of a campaign e-mail: opened by the person who got it,
// or POSTed by their mail client (RFC 8058 one-click), never with a session.
// The token in the path is the server's signature: CSRF-exempt by
// construction, its own per-IP limit.
app.use(EMAIL_UNSUBSCRIBE_PATH, emailUnsubscribeRoutes);

app.use(csrfProtection);

app.get("/healthz", (_req, res) => res.status(200).send("ok"));

app.use("/api", router);

app.use((req, res) => {
  const locale = req.locale || "pt-BR";
  const message = i18n.t(`errors:${ErrorCodes.NOT_FOUND}`, { lng: locale });
  return res.status(404).json({
    ok: false,
    error: { message, code: ErrorCodes.NOT_FOUND },
  });
});

// Error reporting funnels through errorHandlerMiddleware (the single 4-arg
// Express error handler), which calls errorReporter.notify with explicit
// severity + metadata.
app.use(errorHandlerMiddleware);

export { app };
