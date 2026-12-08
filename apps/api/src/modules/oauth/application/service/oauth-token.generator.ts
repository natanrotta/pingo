import { createHash, randomBytes } from "node:crypto";
import { OAUTH_SCOPE } from "@pingo/shared-types";
import {
  OAUTH_ACCESS_TOKEN_TTL_SECONDS,
  OAUTH_REFRESH_TOKEN_TTL_MS,
} from "@modules/oauth/constant/oauth";
import type { NewOAuthTokens } from "@modules/oauth/domain/repository/oauth-grants-repository.interface";
import type { OAuthTokenResponse } from "../dto/oauth.dto";

/** Never `pgo_`: that prefix is how the MCP guard knows a fixed API token. */
const PREFIX = { code: "pgc_", access: "pga_", refresh: "pgr_" } as const;

/** The only form in which a code or a token is stored or compared (R22). */
export const hashOAuthSecret = (value: string): string =>
  createHash("sha256").update(value).digest("hex");

/** An opaque secret of 256 random bits. The clear value leaves in one
 *  response and is dropped; only the hash is kept. */
export function generateOAuthSecret(kind: keyof typeof PREFIX): {
  value: string;
  hash: string;
} {
  const value = `${PREFIX[kind]}${randomBytes(32).toString("base64url")}`;
  return { value, hash: hashOAuthSecret(value) };
}

export const generateClientId = (): string =>
  `mcp_${randomBytes(16).toString("hex")}`;

/** A new pair of tokens: what is stored of it, and what the client gets. */
export function issueOAuthTokens(now: Date): {
  tokens: NewOAuthTokens;
  response: OAuthTokenResponse;
} {
  const access = generateOAuthSecret("access");
  const refresh = generateOAuthSecret("refresh");
  return {
    tokens: {
      accessTokenHash: access.hash,
      accessExpiresAt: new Date(
        now.getTime() + OAUTH_ACCESS_TOKEN_TTL_SECONDS * 1000,
      ),
      refreshTokenHash: refresh.hash,
      refreshExpiresAt: new Date(now.getTime() + OAUTH_REFRESH_TOKEN_TTL_MS),
    },
    response: {
      access_token: access.value,
      token_type: "Bearer",
      expires_in: OAUTH_ACCESS_TOKEN_TTL_SECONDS,
      refresh_token: refresh.value,
      scope: OAUTH_SCOPE,
    },
  };
}
