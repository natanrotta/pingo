import { Writable } from "node:stream";
import { Request, Response as ExpressResponse } from "express";
import type { McpHttpHandler } from "@modelcontextprotocol/server";
import { ResolveAgentUseCase } from "@modules/ai-actions/application/use-case/agents";
import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import { ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { McpController } from "./mcp.controller";

const resolveAgent = vi.hoisted(() => vi.fn());
const resolve = vi.hoisted(() => vi.fn(() => ({ execute: resolveAgent })));

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve },
}));

const access = {
  tokenId: "t",
  accountId: "a",
  agentAccess: "all" as const,
  agentIds: [],
};

describe("McpController", () => {
  const handle = vi.fn<McpHttpHandler["fetch"]>();
  const controller = new McpController({
    fetch: handle,
  } as unknown as McpHttpHandler);

  const run = async (overrides: Partial<Request> = {}) => {
    const headers: Record<string, string> = {
      authorization: "Bearer pgo_secret",
      host: "evil.example",
      "content-type": "application/json",
      "mcp-protocol-version": "2026-07-28",
    };
    const req = {
      method: "POST",
      body: { jsonrpc: "2.0" },
      params: {},
      header: (name: string) => headers[name],
      apiAuth: access,
      ...overrides,
    } as unknown as Request;
    let body = "";
    const res = new Writable({
      write(chunk: Buffer, _encoding, done) {
        body += chunk.toString();
        done();
      },
    }) as unknown as ExpressResponse;
    const status = vi.fn();
    const setHeader = vi.fn();
    Object.assign(res, { status, setHeader });
    await controller.handle(req, res);
    await new Promise((resolve) => res.on("finish", resolve));
    return { body, status, setHeader };
  };

  const answer = () =>
    new Response('{"ok":1}', {
      status: 200,
      headers: { "content-type": "application/json" },
    });

  beforeEach(() => vi.clearAllMocks());

  it("passes the identity on, but never the token or the client's host", async () => {
    handle.mockResolvedValue(answer());
    const { body, status, setHeader } = await run();

    const [request, options] = handle.mock.calls[0]!;
    expect(request.url).toBe("http://pingo.internal/api/mcp");
    expect(request.headers.get("authorization")).toBeNull();
    expect(request.headers.get("mcp-protocol-version")).toBe("2026-07-28");
    expect(options).toEqual({
      parsedBody: { jsonrpc: "2.0" },
      authInfo: {
        token: "",
        clientId: "t",
        scopes: [],
        extra: { identity: { access, agent: null } },
      },
    });
    expect(resolveAgent).not.toHaveBeenCalled();
    expect(status).toHaveBeenCalledWith(200);
    expect(setHeader).toHaveBeenCalledWith("content-type", "application/json");
    expect(body).toBe('{"ok":1}');
  });

  it("connects as the agent named by the URL", async () => {
    const agent = makeAgent({ accountId: "a" });
    resolveAgent.mockResolvedValue(agent);
    handle.mockResolvedValue(answer());

    await run({ params: { agentKey: "sdr-bot" } });

    expect(resolve).toHaveBeenCalledWith(ResolveAgentUseCase);
    expect(resolveAgent).toHaveBeenCalledWith(access, "sdr-bot");
    const [request, options] = handle.mock.calls[0]!;
    expect(request.url).toBe("http://pingo.internal/api/mcp");
    expect(options?.authInfo?.extra).toEqual({ identity: { access, agent } });
  });

  it.each([{}, { agentKey: "sdr-bot" }])(
    "an OAuth authorization is its own agent, whatever the URL %j says",
    async (params) => {
      const agent = makeAgent({ accountId: "a" });
      handle.mockResolvedValue(answer());

      const headers: Record<string, string> = {};
      const req = {
        method: "POST",
        body: {},
        params,
        header: (name: string) => headers[name],
        apiAuth: access,
      } as unknown as Request;
      const res = new Writable({ write: (_c, _e, done) => done() });
      Object.assign(res, {
        status: vi.fn(),
        setHeader: vi.fn(),
        locals: { mcpBoundAgent: agent },
      });
      await controller.handle(req, res as unknown as ExpressResponse);

      // The guard already checked the agent against the token and the URL.
      expect(resolveAgent).not.toHaveBeenCalled();
      expect(handle.mock.calls[0]![1]?.authInfo?.extra).toEqual({
        identity: { access, agent },
      });
    },
  );

  it("ends the request when the agent of the URL cannot be used", async () => {
    resolveAgent.mockRejectedValue(
      new ForbiddenError("x", undefined, ErrorCodes.AGENT_REQUIRED),
    );

    await expect(
      controller.handle(
        {
          params: { agentKey: "other" },
          apiAuth: access,
        } as unknown as Request,
        {} as unknown as ExpressResponse,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
    expect(handle).not.toHaveBeenCalled();
  });

  it("ends an answer without a body", async () => {
    handle.mockResolvedValue(new Response(null, { status: 202 }));
    const { body, status } = await run();
    expect(status).toHaveBeenCalledWith(202);
    expect(body).toBe("");
  });

  it("fails closed without an authenticated token", async () => {
    await expect(
      controller.handle({} as Request, {} as unknown as ExpressResponse),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(handle).not.toHaveBeenCalled();
  });
});
