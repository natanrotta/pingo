import { OAUTH_SCOPE } from "@pingo/shared-types";
import { OAUTH_PATHS } from "@modules/oauth/constant/oauth";
import type { McpResource } from "@modules/oauth/domain/value-object/mcp-resource";
import { PKCE_METHOD } from "@modules/oauth/domain/value-object/pkce";

/** Who issues the tokens: the API's public origin, with no path, so the
 *  metadata of RFC 8414 is at the root well-known address. */
export const oauthIssuer = (apiPublicUrl: string): string =>
  new URL(apiPublicUrl).origin;

/** RFC 8414: what this authorization server does, and nothing it does not.
 *  No implicit grant, no client secret, PKCE with S256 only. */
export function buildAuthorizationServerMetadata(
  apiPublicUrl: string,
): Record<string, unknown> {
  const issuer = oauthIssuer(apiPublicUrl);
  return {
    issuer,
    authorization_endpoint: `${issuer}${OAUTH_PATHS.authorize}`,
    token_endpoint: `${issuer}${OAUTH_PATHS.token}`,
    registration_endpoint: `${issuer}${OAUTH_PATHS.register}`,
    scopes_supported: [OAUTH_SCOPE],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: [PKCE_METHOD],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
  };
}

/** RFC 9728: the MCP URL as a protected resource, and who issues its tokens. */
export function buildProtectedResourceMetadata(
  apiPublicUrl: string,
  resource: McpResource,
): Record<string, unknown> {
  return {
    resource: resource.url,
    authorization_servers: [oauthIssuer(apiPublicUrl)],
    scopes_supported: [OAUTH_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "Pingo",
  };
}
