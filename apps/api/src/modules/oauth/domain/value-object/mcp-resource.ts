import { OAUTH_SCOPE } from "@pingo/shared-types";
import { isAgentKey } from "@modules/ai-actions/domain/value-object/agent-key";
import {
  MAX_URI_LENGTH,
  MCP_RESOURCE_PATH,
  OAUTH_PATHS,
} from "@modules/oauth/constant/oauth";

/**
 * A protected resource of this server (RFC 8707): the MCP URL with no agent,
 * or the MCP URL of one agent. `url` is its one spelling: what a token is
 * issued for and what a request is compared with.
 */
export interface McpResource {
  url: string;
  /** The key in the URL; null for the URL with no agent. */
  agentKey: string | null;
}

const origin = (apiPublicUrl: string): string => new URL(apiPublicUrl).origin;

/** The resource a request to the MCP server is for; null when the key in its
 *  path could never be an agent's. */
export function mcpResource(
  apiPublicUrl: string,
  agentKey: string | null,
): McpResource | null {
  if (agentKey !== null && !isAgentKey(agentKey)) return null;
  const path =
    agentKey === null
      ? MCP_RESOURCE_PATH
      : `${MCP_RESOURCE_PATH}/a/${agentKey}`;
  return { url: `${origin(apiPublicUrl)}${path}`, agentKey };
}

/**
 * Reads the `resource` a client asked a token for. Null unless it is one of
 * this server's MCP URLs: another origin, another path, a query string. A
 * fragment and one trailing slash are ignored, as clients write both.
 */
export function parseMcpResource(
  apiPublicUrl: string,
  value: string,
): McpResource | null {
  if (value.length > MAX_URI_LENGTH) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.origin !== origin(apiPublicUrl) || url.search !== "") return null;
  if (url.username !== "" || url.password !== "") return null;
  const path = url.pathname.replace(/\/$/, "");
  if (path === MCP_RESOURCE_PATH) return mcpResource(apiPublicUrl, null);
  const agent = /^\/api\/mcp\/a\/([^/]+)$/.exec(path);
  return agent ? mcpResource(apiPublicUrl, agent[1]!) : null;
}

/** Where the metadata of a resource is served (RFC 9728 §3.1): the well-known
 *  segment goes before the resource's own path. */
export function resourceMetadataUrl(resource: McpResource): string {
  const url = new URL(resource.url);
  return `${url.origin}${OAUTH_PATHS.resourceMetadata}${url.pathname}`;
}

/**
 * The `WWW-Authenticate` of a 401 from the MCP server (RFC 6750 §3, RFC 9728
 * §5.1): it tells a client that came with no token, or a wrong one, where the
 * metadata of this resource is, and from there who issues its tokens.
 */
export function bearerChallenge(
  resource: McpResource,
  description: string,
): string {
  const quoted = description.replace(/[\\"]/g, "");
  return [
    'Bearer error="invalid_token"',
    `error_description="${quoted}"`,
    `scope="${OAUTH_SCOPE}"`,
    `resource_metadata="${resourceMetadataUrl(resource)}"`,
  ].join(", ");
}
