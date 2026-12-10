import cors from "cors";
import express, { Router } from "express";
import {
  asyncHandler,
  authMiddleware,
  validateRequest,
} from "@core/http/middlewares";
import {
  ConsentDecisionDTOSchema,
  ConsentPreviewDTOSchema,
} from "@modules/oauth/application/dto/oauth.dto";
import { MCP_RESOURCE_PATH, OAUTH_PATHS } from "@modules/oauth/constant/oauth";
import { UuidParamSchema } from "@shared/dto/common.dto";
import { OAuthConsentController } from "../controller/oauth-consent.controller";
import { OAuthController } from "../controller/oauth.controller";
import {
  oauthAuthorizeRateLimit,
  oauthRegisterRateLimit,
} from "../middleware/oauth-rate-limit.middleware";

/**
 * The protocol endpoints, at the root of the API's origin, where the MCP and
 * OAuth specifications look for them. Mounted before the app's CORS allowlist,
 * its body parsers and its CSRF check, so each route brings its own:
 *
 *  - any origin may read the metadata and call the token and registration
 *    endpoints (a browser-based MCP client is on its own origin), and no
 *    credential is allowed with it: none of these routes reads a cookie, which
 *    is also why they need no CSRF token;
 *  - the token endpoint takes a form body, as RFC 6749 requires.
 */
const oauthProtocolRoutes = Router();
const controller = new OAuthController();
const anyOrigin = cors({ origin: "*", methods: ["GET", "POST", "OPTIONS"] });
const smallJson = express.json({ limit: "10kb" });
const smallForm = express.urlencoded({ extended: false, limit: "10kb" });

const resourceMetadataPaths = [
  `${OAUTH_PATHS.resourceMetadata}${MCP_RESOURCE_PATH}`,
  `${OAUTH_PATHS.resourceMetadata}${MCP_RESOURCE_PATH}/a/:agentKey`,
];

oauthProtocolRoutes.options(
  [
    OAUTH_PATHS.serverMetadata,
    ...resourceMetadataPaths,
    OAUTH_PATHS.token,
    OAUTH_PATHS.register,
  ],
  anyOrigin,
);
oauthProtocolRoutes.get(
  OAUTH_PATHS.serverMetadata,
  anyOrigin,
  controller.serverMetadata.bind(controller),
);
oauthProtocolRoutes.get(
  resourceMetadataPaths,
  anyOrigin,
  controller.resourceMetadata.bind(controller),
);
// A navigation of the user's browser: no CORS, and its answer is a redirect.
oauthProtocolRoutes.get(
  OAUTH_PATHS.authorize,
  oauthAuthorizeRateLimit,
  asyncHandler(controller.authorize.bind(controller)),
);
oauthProtocolRoutes.post(
  OAUTH_PATHS.token,
  anyOrigin,
  smallForm,
  smallJson,
  asyncHandler(controller.token.bind(controller)),
);
oauthProtocolRoutes.post(
  OAUTH_PATHS.register,
  anyOrigin,
  oauthRegisterRateLimit,
  smallJson,
  asyncHandler(controller.register.bind(controller)),
);

/** `/api/oauth`: the consent of the signed-in user and the authorizations of
 *  the account, behind the session and the CSRF check like every dashboard
 *  route. */
const oauthRoutes = Router();
const consentController = new OAuthConsentController();

oauthRoutes.use(authMiddleware());

oauthRoutes.post(
  "/consent/preview",
  validateRequest({ body: ConsentPreviewDTOSchema }),
  asyncHandler(consentController.preview.bind(consentController)),
);
oauthRoutes.post(
  "/consent",
  validateRequest({ body: ConsentDecisionDTOSchema }),
  asyncHandler(consentController.decide.bind(consentController)),
);
oauthRoutes.get(
  "/grants",
  asyncHandler(consentController.listGrants.bind(consentController)),
);
oauthRoutes.delete(
  "/grants/:id",
  validateRequest({ params: UuidParamSchema }),
  asyncHandler(consentController.revokeGrant.bind(consentController)),
);

export { oauthProtocolRoutes, oauthRoutes };
