import { Router } from "express";
import { authMiddleware } from "@core/http/middlewares";
import { McpReferenceController } from "../controller/mcp-reference.controller";

/** What the dashboard shows of the public surface, read with the session. */
const developerRoutes = Router();
const mcpReference = new McpReferenceController();

developerRoutes.use(authMiddleware());

developerRoutes.get("/mcp", mcpReference.get.bind(mcpReference));

export { developerRoutes };
