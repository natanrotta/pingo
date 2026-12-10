import { NextFunction, Request, Response } from "express";
import { container } from "tsyringe";
import { getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/server";
import { DI_TOKENS } from "@core/container/tokens";
import { hashApiToken } from "@modules/account/application/service/api-token.generator";
import { makeApiTokenData } from "@modules/account/test/api-token.factory";
import { InMemoryApiTokenRepository } from "@modules/account/test/in-memory-api-token.repository";
import {
  ACCOUNT_ID,
  API_URL,
  makeOAuthHarness,
  MCP_URL,
} from "@modules/oauth/test/oauth-harness";
import { InMemoryCacheProvider } from "@test/mocks/in-memory-cache.provider";
import { ErrorCodes } from "@shared/error/error-codes";
import { boundAgent, mcpAuthMiddleware } from "./mcp-auth.middleware";

const FIXED_TOKEN = "pgo_secret";

describe("mcpAuthMiddleware", () => {
  let harness: ReturnType<typeof makeOAuthHarness>;
  let agentId: string;
  let fixedTokenId: string;

  const run = async (path: string, authorization?: string) => {
    const req = { path, headers: { authorization } } as Request;
    const headers: Record<string, string> = {};
    const res = {
      locals: {},
      setHeader: (name: string, value: string) => {
        headers[name] = value;
      },
    } as unknown as Response;
    const next = vi.fn() as unknown as NextFunction & ReturnType<typeof vi.fn>;
    await mcpAuthMiddleware()(req, res, next);
    return {
      req,
      res,
      next,
      error: next.mock.calls[0]?.[0] as unknown,
      challenge: headers["WWW-Authenticate"],
    };
  };

  beforeEach(async () => {
    harness = makeOAuthHarness();
    agentId = harness.agents.seed({ accountId: ACCOUNT_ID, key: "sdr-bot" }).id;
    const tokens = new InMemoryApiTokenRepository();
    ({ id: fixedTokenId } = await tokens.create(
      makeApiTokenData({
        accountId: ACCOUNT_ID,
        tokenHash: hashApiToken(FIXED_TOKEN),
      }),
    ));
    container.registerInstance(DI_TOKENS.ApiTokenRepository, tokens);
    container.registerInstance(
      DI_TOKENS.CacheProvider,
      new InMemoryCacheProvider(),
    );
    container.registerInstance(DI_TOKENS.AppConfig, harness.config);
    container.registerInstance(DI_TOKENS.LoggerProvider, harness.logger);
    container.registerInstance(DI_TOKENS.OAuthGrantsRepository, harness.grants);
    container.registerInstance(DI_TOKENS.AgentsRepository, harness.agents);
  });
  afterEach(() => container.clearInstances());

  describe("the 401 challenge", () => {
    it.each([
      ["/", MCP_URL],
      ["/a/sdr-bot", `${MCP_URL}/a/sdr-bot`],
      ["/a/sdr-bot/", `${MCP_URL}/a/sdr-bot`],
    ])(
      "a request to %s with no token is told where the metadata of that URL is",
      async (path, resource) => {
        const { error, challenge, next } = await run(path);

        expect(next).toHaveBeenCalledTimes(1);
        expect(error).toMatchObject({
          statusCode: 401,
          code: ErrorCodes.API_TOKEN_MISSING,
        });
        expect(challenge).toBe(
          'Bearer error="invalid_token", error_description="Missing API token", scope="mcp", ' +
            `resource_metadata="${getOAuthProtectedResourceMetadataUrl(new URL(resource))}"`,
        );
      },
    );

    it("is built from the API's own URL, never from the Host header", async () => {
      const { challenge } = await run("/");
      expect(challenge).toContain(
        `resource_metadata="${API_URL}/.well-known/oauth-protected-resource/api/mcp"`,
      );
    });

    it.each(["Bearer pgo_unknown", "Bearer pga_unknown", "Bearer anything"])(
      "comes with an invalid token too: %s",
      async (authorization) => {
        const { error, challenge, req } = await run("/", authorization);
        expect(error).toMatchObject({
          statusCode: 401,
          code: ErrorCodes.API_TOKEN_INVALID,
        });
        expect(challenge).toContain("resource_metadata=");
        expect(req.apiAuth).toBeUndefined();
      },
    );

    it("a path that names no possible agent points at the base URL", async () => {
      const { challenge, error } = await run(
        "/a/Not%20A%20Key",
        "Bearer pga_x",
      );
      expect(error).toMatchObject({ statusCode: 401 });
      expect(challenge).toContain(
        '/.well-known/oauth-protected-resource/api/mcp"',
      );
    });
  });

  describe("the fixed pgo_ token", () => {
    it.each(["/", "/a/sdr-bot", "/a/any-other"])(
      "still authenticates at %s exactly as before, with no agent bound",
      async (path) => {
        const { req, res, next, challenge } = await run(
          path,
          `Bearer ${FIXED_TOKEN}`,
        );

        expect(next).toHaveBeenCalledWith();
        expect(req.apiAuth).toEqual({
          tokenId: fixedTokenId,
          accountId: ACCOUNT_ID,
          agentAccess: "all",
          agentIds: [],
        });
        expect(boundAgent(res)).toBeNull();
        expect(challenge).toBeUndefined();
      },
    );
  });

  describe("an OAuth access token", () => {
    it("is the one agent of its authorization, at the URL it was issued for", async () => {
      const { tokens } = await harness.connect(agentId);
      const { req, res, next } = await run(
        "/",
        `Bearer ${tokens.access_token}`,
      );

      expect(next).toHaveBeenCalledWith();
      const [grant] = await harness.grants.list(ACCOUNT_ID);
      expect(req.apiAuth).toEqual({
        tokenId: grant!.id,
        accountId: ACCOUNT_ID,
        agentAccess: "selected",
        agentIds: [agentId],
      });
      expect(boundAgent(res)).toMatchObject({ id: agentId, key: "sdr-bot" });
    });

    it("issued for an agent's URL works there, and is refused at another agent's URL", async () => {
      harness.agents.seed({ accountId: ACCOUNT_ID, key: "other" });
      const { tokens } = await harness.connect(agentId, {
        resource: `${MCP_URL}/a/sdr-bot`,
      });
      const authorization = `Bearer ${tokens.access_token}`;

      const own = await run("/a/sdr-bot", authorization);
      expect(own.next).toHaveBeenCalledWith();
      expect(boundAgent(own.res)).toMatchObject({ id: agentId });

      for (const path of ["/a/other", "/"]) {
        const refused = await run(path, authorization);
        expect(refused.error).toMatchObject({
          statusCode: 401,
          code: ErrorCodes.API_TOKEN_INVALID,
        });
        expect(refused.req.apiAuth).toBeUndefined();
        expect(boundAgent(refused.res)).toBeNull();
      }
    });

    it("stops at once when its authorization is revoked", async () => {
      const { tokens } = await harness.connect(agentId);
      const [grant] = await harness.grants.list(ACCOUNT_ID);
      await harness.grants.revoke(ACCOUNT_ID, grant!.id);

      const { error, challenge } = await run(
        "/",
        `Bearer ${tokens.access_token}`,
      );
      expect(error).toMatchObject({ statusCode: 401 });
      expect(challenge).toContain('error="invalid_token"');
    });

    it("is refused with 403, and no challenge, when its agent was turned off", async () => {
      const { tokens } = await harness.connect(agentId);
      await harness.agents.update(ACCOUNT_ID, agentId, { active: false });

      const { error, challenge, req } = await run(
        "/",
        `Bearer ${tokens.access_token}`,
      );
      expect(error).toMatchObject({
        statusCode: 403,
        code: ErrorCodes.AGENT_INACTIVE,
      });
      // Asking the user again would not help: the token is fine.
      expect(challenge).toBeUndefined();
      expect(req.apiAuth).toBeUndefined();
    });
  });
});
