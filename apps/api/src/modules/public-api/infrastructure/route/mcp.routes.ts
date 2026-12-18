import { publicFeatureGuard } from "../middleware/public-feature-guard";
import { Router } from "express";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { asyncHandler } from "@core/http/middlewares";
import { mcpAuthMiddleware } from "../middleware/mcp-auth.middleware";
import { apiTokenRateLimit } from "../middleware/api-token-rate-limit.middleware";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { McpController } from "../controller/mcp.controller";
import { createWhatsAppMcpHandler } from "../provider/mcp-handler";

const mcpRoutes = Router();
const controller = new McpController(
  createWhatsAppMcpHandler(
    container.resolve<ILoggerProvider>(DI_TOKENS.LoggerProvider),
  ),
);

// The credential and limit of `/api/v1`, or an OAuth access token issued for
// this URL. Every method is authenticated: the handler itself answers 405 to
// the ones it does not serve.
mcpRoutes.use(mcpAuthMiddleware());
mcpRoutes.use(apiTokenRateLimit);
mcpRoutes.use(publicFeatureGuard(true));
mcpRoutes.all("/", asyncHandler(controller.handle.bind(controller)));
// The agent's own URL: what the user copies from Ações da IA › Agentes.
mcpRoutes.all("/a/:agentKey", asyncHandler(controller.handle.bind(controller)));

export { mcpRoutes };
