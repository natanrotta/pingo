import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import { Request, Response } from "express";
import { container } from "tsyringe";
import type { McpHttpHandler } from "@modelcontextprotocol/server";
import { ResolveAgentUseCase } from "@modules/ai-actions/application/use-case/agents";
import type { McpIdentity } from "../provider/mcp-handler";
import { requireAccess } from "../middleware/api-token-auth.middleware";
import { boundAgent } from "../middleware/mcp-auth.middleware";

// What the MCP protocol reads. Nothing else is passed on, and above all not the
// Authorization header: the token was already checked.
const FORWARDED_HEADERS = [
  "accept",
  "content-type",
  "mcp-method",
  "mcp-name",
  "mcp-protocol-version",
  "mcp-session-id",
];

/**
 * Connects Express to the MCP handler, which speaks web `Request`/`Response`.
 * `/a/:agentKey` says which agent the connection is; a key the token may not
 * use, or of an agent that is turned off, ends the request here. An OAuth
 * authorization is one agent already, whatever the URL: the guard checked it.
 */
export class McpController {
  constructor(private readonly handler: McpHttpHandler) {}

  async handle(req: Request, res: Response): Promise<void> {
    const access = requireAccess(req);
    const { agentKey } = req.params;
    const identity: McpIdentity = {
      access,
      agent:
        boundAgent(res) ??
        (agentKey === undefined
          ? null
          : await container
              .resolve(ResolveAgentUseCase)
              .execute(access, agentKey)),
    };
    const gone = new AbortController();
    res.on("close", () => gone.abort());

    const headers = new Headers();
    for (const name of FORWARDED_HEADERS) {
      const value = req.header(name);
      if (value !== undefined) headers.set(name, value);
    }
    const response = await this.handler.fetch(
      // The host is fixed on purpose: the Host header is the client's word.
      new globalThis.Request("http://pingo.internal/api/mcp", {
        method: req.method,
        headers,
        signal: gone.signal,
      }),
      {
        parsedBody: req.body,
        authInfo: {
          token: "",
          clientId: access.tokenId,
          scopes: [],
          extra: { identity },
        },
      },
    );

    res.status(response.status);
    response.headers.forEach((value, name) => res.setHeader(name, value));
    if (!response.body) {
      res.end();
      return;
    }
    Readable.fromWeb(response.body as ReadableStream)
      .on("error", () => res.destroy())
      .pipe(res);
  }
}
