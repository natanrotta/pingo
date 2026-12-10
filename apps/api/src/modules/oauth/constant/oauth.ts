/** The authorization server's own paths, under the API's public URL. */
export const OAUTH_PATHS = {
  authorize: "/oauth/authorize",
  token: "/oauth/token",
  register: "/oauth/register",
  serverMetadata: "/.well-known/oauth-authorization-server",
  resourceMetadata: "/.well-known/oauth-protected-resource",
} as const;

/** The consent screen of the dashboard, under `FRONTEND_URL`. */
export const OAUTH_CONSENT_PATH = "/oauth/consent";

/** The MCP server, the one protected resource. */
export const MCP_RESOURCE_PATH = "/api/mcp";

/** A code lives just long enough for the client to exchange it. */
export const OAUTH_CODE_TTL_MS = 60 * 1000;
export const OAUTH_ACCESS_TOKEN_TTL_SECONDS = 60 * 60;
/** Sliding: every rotation issues a refresh token with this much again. */
export const OAUTH_REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** How long the copy of a client's metadata document is trusted. */
export const CLIENT_METADATA_TTL_MS = 60 * 60 * 1000;
export const CLIENT_METADATA_MAX_BYTES = 16 * 1024;
export const CLIENT_METADATA_TIMEOUT_MS = 5000;

/** A client nobody authorized is forgotten after this long. */
export const UNUSED_CLIENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const MAX_REDIRECT_URIS = 10;
export const MAX_URI_LENGTH = 2000;
export const MAX_CLIENT_NAME_LENGTH = 120;

/** `last_used_at` of a grant is written at most this often. */
export const GRANT_LAST_USED_STEP_MS = 60 * 1000;
