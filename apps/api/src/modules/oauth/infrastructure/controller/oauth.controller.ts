import { Request, Response } from "express";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import {
  AuthorizationParamsSchema,
  TokenRequestSchema,
} from "@modules/oauth/application/dto/oauth.dto";
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
} from "@modules/oauth/application/service/oauth-metadata.builder";
import { StartAuthorizationUseCase } from "@modules/oauth/application/use-case/authorization";
import { RegisterClientUseCase } from "@modules/oauth/application/use-case/client";
import {
  ExchangeCodeUseCase,
  RefreshTokenUseCase,
} from "@modules/oauth/application/use-case/token";
import { mcpResource } from "@modules/oauth/domain/value-object/mcp-resource";
import { OAuthProtocolError } from "@modules/oauth/domain/value-object/oauth-protocol-error";
import type { AppConfig } from "@shared/provider/app-config.interface";

const GRANT_TYPES = ["authorization_code", "refresh_token"];

/**
 * The protocol endpoints of the authorization server, called by agent
 * platforms and by the user's browser on its way to the consent screen. They
 * answer in OAuth's own shapes (RFC 6749, 7591, 8414, 9728), never in the
 * API's envelope, and never read a cookie.
 */
export class OAuthController {
  private get apiPublicUrl(): string {
    return container.resolve<AppConfig>(DI_TOKENS.AppConfig).API_PUBLIC_URL;
  }

  serverMetadata(_req: Request, res: Response): Response {
    return res
      .status(200)
      .json(buildAuthorizationServerMetadata(this.apiPublicUrl));
  }

  /** The MCP URL with no agent, or the one of the agent in the path. */
  resourceMetadata(req: Request, res: Response): Response {
    const resource = mcpResource(
      this.apiPublicUrl,
      (req.params as { agentKey?: string }).agentKey ?? null,
    );
    if (!resource) {
      return res.status(404).json({ error: "not_found" });
    }
    return res
      .status(200)
      .json(buildProtectedResourceMetadata(this.apiPublicUrl, resource));
  }

  /** Always a redirect: to the consent screen, or back to the client. */
  async authorize(req: Request, res: Response): Promise<void> {
    const parsed = AuthorizationParamsSchema.safeParse(req.query);
    const target = await container
      .resolve(StartAuthorizationUseCase)
      // A malformed query names no client: the consent screen says so.
      .execute(parsed.success ? parsed.data : {});
    res.setHeader("Cache-Control", "no-store");
    res.redirect(302, target);
  }

  async token(req: Request, res: Response): Promise<Response> {
    res.setHeader("Cache-Control", "no-store");
    const parsed = TokenRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      const grantType = (req.body as { grant_type?: unknown } | undefined)
        ?.grant_type;
      return sendOAuthError(
        res,
        GRANT_TYPES.includes(grantType as string)
          ? new OAuthProtocolError("invalid_request", "Malformed token request")
          : new OAuthProtocolError(
              "unsupported_grant_type",
              "Only authorization_code and refresh_token are supported",
            ),
      );
    }
    try {
      const tokens =
        parsed.data.grant_type === "authorization_code"
          ? await container.resolve(ExchangeCodeUseCase).execute(parsed.data)
          : await container.resolve(RefreshTokenUseCase).execute(parsed.data);
      return res.status(200).json(tokens);
    } catch (error) {
      return sendOAuthError(res, error);
    }
  }

  async register(req: Request, res: Response): Promise<Response> {
    res.setHeader("Cache-Control", "no-store");
    try {
      const client = await container
        .resolve(RegisterClientUseCase)
        .execute(req.body);
      return res.status(201).json(client);
    } catch (error) {
      return sendOAuthError(res, error);
    }
  }
}

/** Anything that is not a protocol refusal goes to the app's error handler. */
function sendOAuthError(res: Response, error: unknown): Response {
  if (!(error instanceof OAuthProtocolError)) throw error;
  return res
    .status(error.statusCode)
    .json({ error: error.error, error_description: error.message });
}
