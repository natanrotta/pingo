import type { Request, Response } from "express";
import { PublicAgentsController } from "./public-agents.controller";

const execute = vi.fn();
const one = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute, one })) },
}));

const reqRes = (params: Record<string, string> = {}) => {
  const req = {
    params,
    apiAuth: {
      tokenId: "t",
      accountId: "acc-1",
      agentAccess: "all",
      agentIds: [],
    },
  } as unknown as Request;
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  return { req, res: { status } as unknown as Response, status, json };
};

describe("PublicAgentsController", () => {
  const controller = new PublicAgentsController();

  beforeEach(() => vi.clearAllMocks());

  it("lists the agents of the token's account", async () => {
    execute.mockResolvedValue([{ key: "sdr-bot" }]);
    const { req, res, json } = reqRes();

    await controller.list(req, res);

    expect(execute).toHaveBeenCalledWith("acc-1");
    expect(json).toHaveBeenCalledWith({ ok: true, data: [{ key: "sdr-bot" }] });
  });

  it("reads one agent by the key of the path", async () => {
    one.mockResolvedValue({ key: "sdr-bot" });
    const { req, res, status } = reqRes({ key: "sdr-bot" });

    await controller.get(req, res);

    expect(one).toHaveBeenCalledWith("acc-1", "sdr-bot");
    expect(status).toHaveBeenCalledWith(200);
  });

  it("refuses a request that the token guard did not authenticate", async () => {
    const { req, res } = reqRes();
    delete (req as { apiAuth?: unknown }).apiAuth;

    await expect(controller.list(req, res)).rejects.toMatchObject({
      statusCode: 401,
    });
  });
});
