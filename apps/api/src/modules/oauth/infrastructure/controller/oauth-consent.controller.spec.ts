import { Request, Response } from "express";
import {
  DecideConsentUseCase,
  PreviewConsentUseCase,
} from "@modules/oauth/application/use-case/authorization";
import {
  ListGrantsUseCase,
  RevokeGrantUseCase,
} from "@modules/oauth/application/use-case/grant";
import { OAuthConsentController } from "./oauth-consent.controller";

const execute = vi.hoisted(() => vi.fn());
const resolve = vi.hoisted(() => vi.fn(() => ({ execute })));

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve },
}));

const auth = { accountId: "account-1", userId: "user-1", language: "pt-BR" };
const mockRes = () => {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
  };
  return res as typeof res & Response;
};
const params = { client_id: "mcp_x", redirect_uri: "https://c.example/cb" };

describe("OAuthConsentController", () => {
  const controller = new OAuthConsentController();

  beforeEach(() => vi.clearAllMocks());

  it("previews the consent for the account of the session", async () => {
    execute.mockResolvedValue({ client: { name: "Claude" } });
    const res = mockRes();
    await controller.preview({ auth, body: { params } } as Request, res);

    expect(resolve).toHaveBeenCalledWith(PreviewConsentUseCase);
    expect(execute).toHaveBeenCalledWith({ accountId: "account-1", params });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      data: { client: { name: "Claude" } },
    });
  });

  it("decides as the user of the session, whatever the body says", async () => {
    execute.mockResolvedValue({ redirectUrl: "https://c.example/cb?code=x" });
    const res = mockRes();
    await controller.decide(
      {
        auth,
        body: {
          params,
          decision: "approve",
          agentId: "agent-1",
          accountId: "account-2",
          userId: "user-2",
        },
      } as Request,
      res,
    );

    expect(resolve).toHaveBeenCalledWith(DecideConsentUseCase);
    expect(execute).toHaveBeenCalledWith({
      params,
      decision: "approve",
      agentId: "agent-1",
      accountId: "account-1",
      userId: "user-1",
    });
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      data: { redirectUrl: "https://c.example/cb?code=x" },
    });
  });

  it("lists the authorizations of the account", async () => {
    execute.mockResolvedValue([{ id: "grant-1" }]);
    const res = mockRes();
    await controller.listGrants({ auth } as Request, res);

    expect(resolve).toHaveBeenCalledWith(ListGrantsUseCase);
    expect(execute).toHaveBeenCalledWith("account-1");
    expect(res.json).toHaveBeenCalledWith({
      ok: true,
      data: [{ id: "grant-1" }],
    });
  });

  it("revokes one of them and answers 204", async () => {
    execute.mockResolvedValue(undefined);
    const res = mockRes();
    await controller.revokeGrant(
      { auth, params: { id: "grant-1" } } as unknown as Request,
      res,
    );

    expect(resolve).toHaveBeenCalledWith(RevokeGrantUseCase);
    expect(execute).toHaveBeenCalledWith({
      accountId: "account-1",
      userId: "user-1",
      grantId: "grant-1",
    });
    expect(res.status).toHaveBeenCalledWith(204);
  });
});
