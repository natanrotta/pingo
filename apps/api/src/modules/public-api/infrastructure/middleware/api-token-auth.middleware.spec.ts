import express, { NextFunction, Request, Response } from "express";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { container } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { RevokeApiTokenUseCase } from "@modules/account/application/use-case/api-token";
import { makeApiTokenData } from "@modules/account/test/api-token.factory";
import { InMemoryApiTokenRepository } from "@modules/account/test/in-memory-api-token.repository";
import {
  apiTokenCacheKey,
  hashApiToken,
} from "@modules/account/application/service/api-token.generator";
import { mockAppConfig, mockLoggerProvider } from "@test/mocks";
import { InMemoryCacheProvider } from "@test/mocks/in-memory-cache.provider";
import type { AppError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { McpController } from "../controller/mcp.controller";
import { createWhatsAppMcpHandler } from "../provider/mcp-handler";
import {
  apiTokenAuthMiddleware,
  requireAccess,
} from "./api-token-auth.middleware";

const TOKEN = "pgo_secret";

describe("apiTokenAuthMiddleware", () => {
  let tokens: InMemoryApiTokenRepository;
  let cache: InMemoryCacheProvider;
  let tokenId: string;

  const run = async (authorization?: string) => {
    const req = { headers: { authorization } } as Request;
    const next = vi.fn();
    await apiTokenAuthMiddleware()(req, {} as Response, next);
    return { req, error: next.mock.calls[0]?.[0] as unknown, next };
  };

  beforeEach(async () => {
    tokens = new InMemoryApiTokenRepository();
    cache = new InMemoryCacheProvider();
    container.registerInstance(DI_TOKENS.CacheProvider, cache);
    container.registerInstance(DI_TOKENS.ApiTokenRepository, tokens);
    container.registerInstance(DI_TOKENS.AppConfig, mockAppConfig());
    container.registerInstance(DI_TOKENS.LoggerProvider, mockLoggerProvider());
    ({ id: tokenId } = await tokens.create(
      makeApiTokenData({
        agentAccess: "selected",
        agentIds: ["agent-1"],
        tokenHash: hashApiToken(TOKEN),
      }),
    ));
  });
  afterEach(() => container.clearInstances());

  it.each([undefined, "", "Bearer", "Bearer ", "Basic abc", `${TOKEN}`])(
    "401 API_TOKEN_MISSING for %j",
    async (header) => {
      const { req, error } = await run(header);
      expect(error).toMatchObject({ code: ErrorCodes.API_TOKEN_MISSING });
      expect(req.apiAuth).toBeUndefined();
    },
  );

  it("an unknown and a revoked token look the same", async () => {
    const unknown = await run("Bearer pgo_unknown");
    await tokens.revoke("a", tokenId);
    const revoked = await run(`Bearer ${TOKEN}`);
    for (const { req, error } of [unknown, revoked]) {
      expect(error).toMatchObject({
        code: ErrorCodes.API_TOKEN_INVALID,
        statusCode: 401,
      });
      expect(req.apiAuth).toBeUndefined();
    }
  });

  it("gives the request who the token is, from the database and from the cache", async () => {
    const find = vi.spyOn(tokens, "findActiveByHash");
    const expected = {
      tokenId,
      accountId: "a",
      agentAccess: "selected",
      agentIds: ["agent-1"],
    };
    expect((await run(`Bearer ${TOKEN}`)).req.apiAuth).toEqual(expected);
    expect((await run(`Bearer ${TOKEN}`)).req.apiAuth).toEqual(expected);
    expect(find).toHaveBeenCalledTimes(2); // both by the first request
    expect(tokens.touched).toEqual([tokenId]);
  });

  it.each(["agentAccess", "agentIds"] as const)(
    "never trusts a cached access without %s: it reads the token again",
    async (field) => {
      const key = apiTokenCacheKey(hashApiToken(TOKEN));
      const { access } = (await tokens.findActiveByHash(hashApiToken(TOKEN)))!;
      // As a cache entry written before the agents existed.
      const old: Partial<typeof access> = { ...access };
      delete old[field];
      await cache.set(key, JSON.stringify(old));
      const find = vi.spyOn(tokens, "findActiveByHash");

      const { req } = await run(`Bearer ${TOKEN}`);

      expect(find).toHaveBeenCalled();
      expect(req.apiAuth).toEqual(access);
      // And the entry is replaced by a complete one.
      expect(await cache.get(key)).toEqual(access);
    },
  );

  it("works with the cache down, and when the stamp fails", async () => {
    vi.spyOn(cache, "get").mockRejectedValue(new Error("redis down"));
    vi.spyOn(cache, "set").mockRejectedValue(new Error("redis down"));
    vi.spyOn(tokens, "touchLastUsed").mockRejectedValue(new Error("db busy"));
    const { req, error } = await run(`Bearer ${TOKEN}`);
    expect(error).toBeUndefined();
    expect(req.apiAuth?.tokenId).toBe(tokenId);
  });

  it("a token revoked while it is being cached does not stay there", async () => {
    const set = cache.set.bind(cache);
    vi.spyOn(cache, "set").mockImplementation(async (...args) => {
      // Revoking evicts first; the entry would then be written back.
      await tokens.revoke("a", tokenId);
      return set(...args);
    });
    const first = await run(`Bearer ${TOKEN}`);
    const second = await run(`Bearer ${TOKEN}`);
    for (const { req, error } of [first, second]) {
      expect(error).toMatchObject({ code: ErrorCodes.API_TOKEN_INVALID });
      expect(req.apiAuth).toBeUndefined();
    }
  });

  it("never puts the clear token in the cache", async () => {
    const set = vi.spyOn(cache, "set");
    await run(`Bearer ${TOKEN}`);
    expect(JSON.stringify(set.mock.calls)).not.toContain(TOKEN);
  });

  describe("revoking, over HTTP on REST and MCP", () => {
    let server: Server;
    let base: string;

    beforeEach(async () => {
      const logger = mockLoggerProvider();
      const mcp = new McpController(createWhatsAppMcpHandler(logger));
      const app = express();
      app.use(express.json());
      app.get("/api/v1/ping", apiTokenAuthMiddleware(), (_req, res) => {
        res.json({ ok: true });
      });
      app.post("/api/mcp", apiTokenAuthMiddleware(), (req, res, next) => {
        mcp.handle(req, res).catch(next);
      });
      app.use(
        (err: AppError, _req: Request, res: Response, _next: NextFunction) =>
          res.status(err.statusCode ?? 500).json({ code: err.code }),
      );
      await new Promise<void>((resolve) => {
        server = app.listen(0, "127.0.0.1", () => resolve());
      });
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterEach(() => new Promise((resolve) => server.close(resolve)));

    const rest = () =>
      fetch(`${base}/api/v1/ping`, {
        headers: { authorization: `Bearer ${TOKEN}` },
      });
    const mcp = () =>
      fetch(`${base}/api/mcp`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${TOKEN}`,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          "mcp-protocol-version": "2025-11-25",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });

    it("stops the token on the very next request, cached or not", async () => {
      // Both answer, and the access is now in the cache.
      expect((await rest()).status).toBe(200);
      const listed = await mcp();
      expect(listed.status).toBe(200);
      expect(await listed.text()).toContain("chats_list");
      expect(
        await cache.get(apiTokenCacheKey(hashApiToken(TOKEN))),
      ).toMatchObject({ tokenId });

      await new RevokeApiTokenUseCase(
        tokens,
        cache,
        mockLoggerProvider(),
      ).execute({ accountId: "a", userId: "u", tokenId });

      for (const response of [await rest(), await mcp()]) {
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({
          code: ErrorCodes.API_TOKEN_INVALID,
        });
      }
    });
  });
});

describe("requireAccess", () => {
  it("fails closed when the request was never authenticated", () => {
    expect(() => requireAccess({} as Request)).toThrow(
      expect.objectContaining({
        statusCode: 401,
        code: ErrorCodes.API_TOKEN_MISSING,
      }),
    );
  });
});
