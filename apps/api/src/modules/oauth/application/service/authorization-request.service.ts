import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { OAuthClient } from "@modules/oauth/domain/entity/oauth-client.entity";
import {
  type McpResource,
  parseMcpResource,
} from "@modules/oauth/domain/value-object/mcp-resource";
import {
  isCodeChallenge,
  PKCE_METHOD,
} from "@modules/oauth/domain/value-object/pkce";
import { BadRequestError } from "@shared/error";
import { type ErrorCode, ErrorCodes } from "@shared/error/error-codes";
import type { AppConfig } from "@shared/provider/app-config.interface";
import type { AuthorizationParams } from "../dto/oauth.dto";
import type { OAuthClientResolver } from "./client-resolver.service";
import { oauthIssuer } from "./oauth-metadata.builder";

export interface ValidAuthorizationRequest {
  client: OAuthClient;
  redirectUri: string;
  state: string | null;
  codeChallenge: string;
  resource: McpResource;
}

export type AuthorizationCheck =
  | ({ outcome: "valid" } & ValidAuthorizationRequest)
  /** The client or its redirect URI is not known: there is nowhere safe to
   *  send the user back, so the error is shown to the user instead. */
  | { outcome: "refused"; code: ErrorCode }
  /** The client is known and the request is wrong: it is told so at its own
   *  redirect URI (RFC 6749 §4.1.2.1). */
  | {
      outcome: "rejected";
      redirectUri: string;
      state: string | null;
      error: "invalid_request" | "unsupported_response_type" | "invalid_target";
      description: string;
    };

/**
 * The one check of an authorization request. It runs when the request
 * arrives, when the consent screen opens and again when the user decides:
 * the parameters travel through the browser in between, so nothing checked
 * earlier is trusted later.
 */
@injectable()
export class AuthorizationRequestService {
  constructor(
    @inject(DI_TOKENS.OAuthClientResolver)
    private readonly clients: OAuthClientResolver,
    @inject(DI_TOKENS.AppConfig)
    private readonly config: AppConfig,
  ) {}

  async check(params: AuthorizationParams): Promise<AuthorizationCheck> {
    const client = params.client_id
      ? await this.clients.resolve(params.client_id)
      : null;
    if (!client) {
      return { outcome: "refused", code: ErrorCodes.OAUTH_CLIENT_INVALID };
    }
    const redirectUri = params.redirect_uri;
    if (!redirectUri || !client.allowsRedirect(redirectUri)) {
      return {
        outcome: "refused",
        code: ErrorCodes.OAUTH_REDIRECT_URI_INVALID,
      };
    }

    const state = params.state ?? null;
    const reject = (
      error: "invalid_request" | "unsupported_response_type" | "invalid_target",
      description: string,
    ): AuthorizationCheck => ({
      outcome: "rejected",
      redirectUri,
      state,
      error,
      description,
    });

    if (params.response_type !== "code") {
      return reject(
        "unsupported_response_type",
        "Only the authorization code is supported",
      );
    }
    if (
      params.code_challenge_method !== PKCE_METHOD ||
      !params.code_challenge ||
      !isCodeChallenge(params.code_challenge)
    ) {
      return reject("invalid_request", "PKCE with S256 is required");
    }
    const resource = params.resource
      ? parseMcpResource(this.config.API_PUBLIC_URL, params.resource)
      : null;
    if (!resource) {
      return reject(
        "invalid_target",
        "The resource parameter must be the URL of this MCP server",
      );
    }
    return {
      outcome: "valid",
      client,
      redirectUri,
      state,
      codeChallenge: params.code_challenge,
      resource,
    };
  }

  /** The same check for the consent screen, where a wrong request is an error
   *  the user sees: by then nothing is sent to the client. */
  async require(
    params: AuthorizationParams,
  ): Promise<ValidAuthorizationRequest> {
    const check = await this.check(params);
    if (check.outcome === "valid") return check;
    throw check.outcome === "refused"
      ? new BadRequestError("Unknown client", undefined, check.code)
      : new BadRequestError(
          check.description,
          undefined,
          ErrorCodes.OAUTH_REQUEST_INVALID,
        );
  }

  /** The client's redirect URI with the answer in its query. `iss` says who
   *  answered (RFC 9207), so a client that talks to several servers cannot be
   *  handed another server's code. */
  redirectBack(
    redirectUri: string,
    state: string | null,
    answer: Record<string, string>,
  ): string {
    const url = new URL(redirectUri);
    for (const [name, value] of Object.entries(answer)) {
      url.searchParams.set(name, value);
    }
    if (state !== null) url.searchParams.set("state", state);
    url.searchParams.set("iss", oauthIssuer(this.config.API_PUBLIC_URL));
    return url.toString();
  }
}
