import { Request, Response, NextFunction } from "express";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { isApiToken } from "@modules/account/application/service/api-token.generator";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import { AuthenticateAccessTokenUseCase } from "@modules/oauth/application/use-case/token";
import {
  bearerChallenge,
  mcpResource,
} from "@modules/oauth/domain/value-object/mcp-resource";
import type { AppConfig } from "@shared/provider/app-config.interface";
import { UnauthorizedError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { apiTokenAuthMiddleware } from "./api-token-auth.middleware";

const BOUND_AGENT = "mcpBoundAgent";

/** The agent an OAuth authorization is, when that is how the request
 *  authenticated; null for a fixed token, which names its agent in the URL. */
export const boundAgent = (res: Response): Agent | null =>
  ((res.locals as Record<string, unknown> | undefined)?.[BOUND_AGENT] as
    Agent | undefined) ?? null;

/**
 * Auth guard of `/api/mcp`: the MCP server as an OAuth protected resource.
 *
 *  - `Bearer pgo_…` is the fixed API token, checked exactly as on `/api/v1`;
 *  - any other Bearer is an OAuth access token: accepted only when it was
 *    issued for the URL of this request, and then the connection is the one
 *    agent of its authorization (`boundAgent`);
 *  - every 401 carries the `WWW-Authenticate` challenge that points a client
 *    at the metadata of this URL, which is how one that came with no token
 *    finds where to ask the user for access.
 *
 * The URL compared with the token is built from `API_PUBLIC_URL` and the
 * path: the Host header is the client's word.
 */
export function mcpAuthMiddleware() {
  const fixedToken = apiTokenAuthMiddleware();
  const config = container.resolve<AppConfig>(DI_TOKENS.AppConfig);
  const baseResource = mcpResource(config.API_PUBLIC_URL, null)!;

  return async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    // `req.path` is relative to the mount: "/" or "/a/<key>".
    const agentKey = /^\/a\/([^/]+)\/?$/.exec(req.path)?.[1] ?? null;
    const resource = mcpResource(config.API_PUBLIC_URL, agentKey);
    const refuse = (error: unknown): void => {
      if (error instanceof UnauthorizedError) {
        res.setHeader(
          "WWW-Authenticate",
          bearerChallenge(resource ?? baseResource, error.message),
        );
      }
      next(error);
    };

    const [, token] = /^Bearer +(\S+)\s*$/.exec(
      req.headers.authorization ?? "",
    ) ?? [undefined, undefined];
    if (!token || isApiToken(token)) {
      await fixedToken(req, res, (error?: unknown) =>
        error ? refuse(error) : next(),
      );
      return;
    }

    try {
      // A key that could never be an agent's is no URL a token was issued for.
      if (!resource) {
        throw new UnauthorizedError(
          "Invalid access token",
          undefined,
          ErrorCodes.API_TOKEN_INVALID,
        );
      }
      const access = await container
        .resolve(AuthenticateAccessTokenUseCase)
        .execute({ token, resource });
      req.apiAuth = {
        tokenId: access.grantId,
        accountId: access.accountId,
        agentAccess: "selected",
        agentIds: [access.agent.id],
      };
      res.locals[BOUND_AGENT] = access.agent;
      next();
    } catch (error) {
      refuse(error);
    }
  };
}
