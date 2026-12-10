import { resolveApiUrl } from "@/shared/utils/apiUrl";

/** Where a token is used: the REST API and the MCP server. The MCP address
 *  with no agent only reads; an agent connects at `<mcp>/a/<its key>`. */
export function resolveApiEndpoints(): { rest: string; mcp: string } {
  const base = resolveApiUrl();
  return { rest: `${base}/v1`, mcp: `${base}/mcp` };
}
