import type { NextFunction, Request, Response } from "express";
import { ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { requireAccess } from "./api-token-auth.middleware";

/**
 * A write of the REST API runs with no agent, so no policy and no approval
 * stand in front of it. A token limited to some agents acts only as them,
 * through the MCP: here it reads, and a write is refused (`AGENT_REQUIRED`).
 */
export function requireAccountToken() {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (requireAccess(req).agentAccess !== "all") {
        throw new ForbiddenError(
          "This token acts only through its agents",
          undefined,
          ErrorCodes.AGENT_REQUIRED,
        );
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}
