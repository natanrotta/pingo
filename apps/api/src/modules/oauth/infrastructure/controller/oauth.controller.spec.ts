import { Request, Response } from "express";
import { DI_TOKENS } from "@core/container/tokens";
import { StartAuthorizationUseCase } from "@modules/oauth/application/use-case/authorization";
import { RegisterClientUseCase } from "@modules/oauth/application/use-case/client";
import {
  ExchangeCodeUseCase,
  RefreshTokenUseCase,
} from "@modules/oauth/application/use-case/token";
import { OAuthProtocolError } from "@modules/oauth/domain/value-object/oauth-protocol-error";
import { mockAppConfig } from "@test/mocks";
import { OAuthController } from "./oauth.controller";

const execute = vi.hoisted(() => vi.fn());
const resolve = vi.hoisted(() => vi.fn());

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve },
}));

const mockRes = () => {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    setHeader: vi.fn(),
    redirect: vi.fn(),
  };
  return res as typeof res & Response;
};

describe("OAuthController", () => {
  const controller = new OAuthController();

  beforeEach(() => {
    vi.clearAllMocks();
    resolve.mockImplementation((token: unknown) =>
      token === DI_TOKENS.AppConfig
        ? mockAppConfig({ API_PUBLIC_URL: "https://api.test" })
        : { execute },
    );
  });

  describe("metadata", () => {
    it("serves the authorization server metadata, bare (RFC 8414)", () => {
      const res = mockRes();
      controller.serverMetadata({} as Request, res);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          issuer: "https://api.test",
          token_endpoint: "https://api.test/oauth/token",
        }),
      );
    });

    it.each([
      [{}, "https://api.test/api/mcp"],
      [{ agentKey: "sdr-bot" }, "https://api.test/api/mcp/a/sdr-bot"],
    ])("serves the metadata of the MCP URL of %j (RFC 9728)", (params, url) => {
      const res = mockRes();
      controller.resourceMetadata({ params } as unknown as Request, res);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          resource: url,
          authorization_servers: ["https://api.test"],
        }),
      );
    });

    it("knows no resource for a key no agent could have", () => {
      const res = mockRes();
      controller.resourceMetadata(
        { params: { agentKey: "Not A Key" } } as unknown as Request,
        res,
      );
      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe("GET /oauth/authorize", () => {
    it("redirects to wherever the use case says, and is never cached", async () => {
      execute.mockResolvedValue("https://app.test/oauth/consent?client_id=c");
      const res = mockRes();
      await controller.authorize(
        { query: { client_id: "c", ignored: "x" } } as unknown as Request,
        res,
      );
      expect(resolve).toHaveBeenCalledWith(StartAuthorizationUseCase);
      expect(execute).toHaveBeenCalledWith({ client_id: "c" });
      expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
      expect(res.redirect).toHaveBeenCalledWith(
        302,
        "https://app.test/oauth/consent?client_id=c",
      );
    });

    it("a parameter sent twice names no request at all", async () => {
      execute.mockResolvedValue("https://app.test/oauth/consent?error=X");
      await controller.authorize(
        {
          query: { client_id: "c", redirect_uri: ["a", "b"] },
        } as unknown as Request,
        mockRes(),
      );
      expect(execute).toHaveBeenCalledWith({});
    });
  });

  describe("POST /oauth/token", () => {
    const code = {
      grant_type: "authorization_code",
      code: "pgc_x",
      client_id: "mcp_x",
      code_verifier: "v".repeat(43),
    };
    const tokens = { access_token: "pga_x", token_type: "Bearer" };

    it("exchanges a code", async () => {
      execute.mockResolvedValue(tokens);
      const res = mockRes();
      await controller.token({ body: code } as Request, res);
      expect(resolve).toHaveBeenCalledWith(ExchangeCodeUseCase);
      expect(execute).toHaveBeenCalledWith(code);
      expect(res.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
      expect(res.status).toHaveBeenCalledWith(200);
      // The bare token response of RFC 6749, not the API's envelope.
      expect(res.json).toHaveBeenCalledWith(tokens);
    });

    it("refreshes", async () => {
      execute.mockResolvedValue(tokens);
      const body = {
        grant_type: "refresh_token",
        refresh_token: "pgr_x",
        client_id: "mcp_x",
      };
      await controller.token({ body } as Request, mockRes());
      expect(resolve).toHaveBeenCalledWith(RefreshTokenUseCase);
      expect(execute).toHaveBeenCalledWith(body);
    });

    it("answers a refusal in OAuth's own body", async () => {
      execute.mockRejectedValue(
        new OAuthProtocolError("invalid_grant", "The code is not valid"),
      );
      const res = mockRes();
      await controller.token({ body: code } as Request, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "invalid_grant",
        error_description: "The code is not valid",
      });
    });

    it.each([
      [{ grant_type: "implicit" }, "unsupported_grant_type"],
      [
        { grant_type: "client_credentials", client_id: "x" },
        "unsupported_grant_type",
      ],
      [undefined, "unsupported_grant_type"],
      [{ grant_type: "authorization_code", code: "pgc_x" }, "invalid_request"],
      [{ grant_type: "refresh_token" }, "invalid_request"],
    ])(
      "refuses the body %j with %s, before any use case",
      async (body, error) => {
        const res = mockRes();
        await controller.token({ body } as Request, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(res.json).toHaveBeenCalledWith(
          expect.objectContaining({ error }),
        );
        expect(execute).not.toHaveBeenCalled();
      },
    );

    it("leaves a failure that is no refusal to the app's error handler", async () => {
      execute.mockRejectedValue(new Error("db down"));
      await expect(
        controller.token({ body: code } as Request, mockRes()),
      ).rejects.toThrow("db down");
    });
  });

  describe("POST /oauth/register", () => {
    it("registers the client and answers 201 with its id", async () => {
      execute.mockResolvedValue({ client_id: "mcp_x" });
      const res = mockRes();
      const body = { redirect_uris: ["https://c.example/cb"] };
      await controller.register({ body } as Request, res);
      expect(resolve).toHaveBeenCalledWith(RegisterClientUseCase);
      expect(execute).toHaveBeenCalledWith(body);
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({ client_id: "mcp_x" });
    });

    it("answers a refusal as RFC 7591 says", async () => {
      execute.mockRejectedValue(
        new OAuthProtocolError("invalid_redirect_uri", "https only"),
      );
      const res = mockRes();
      await controller.register({ body: {} } as Request, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        error: "invalid_redirect_uri",
        error_description: "https only",
      });
    });
  });
});
