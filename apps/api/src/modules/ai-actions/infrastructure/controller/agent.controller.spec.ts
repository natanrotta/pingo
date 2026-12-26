import { Request, Response } from "express";
import { AgentController } from "./agent.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    body: {},
    params: { id: "g1" },
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
    ...overrides,
  } as unknown as Request;
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status, json, send } as unknown as Response;
  return { req, res, status, json, send };
}

describe("AgentController", () => {
  const controller = new AgentController();

  beforeEach(() => vi.clearAllMocks());

  it("list → 200, for the session's account", async () => {
    mockExecute.mockResolvedValue([]);
    const { req, res, json } = mockReqRes();
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(json).toHaveBeenCalledWith({ ok: true, data: [] });
  });

  it("create → 201, never for an account of the body", async () => {
    mockExecute.mockResolvedValue({ agent: {} });
    const { req, res, status } = mockReqRes({
      body: { name: "SDR", color: 1, accountId: "someone-else" },
    });
    await controller.create(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      name: "SDR",
      color: 1,
      accountId: "acc-1",
      userId: "u-1",
    });
    expect(status).toHaveBeenCalledWith(201);
  });

  it("update → 200, with the id of the path", async () => {
    mockExecute.mockResolvedValue({ agent: {} });
    const { req, res, status } = mockReqRes({
      body: { active: false, agentId: "other" },
    });
    await controller.update(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      active: false,
      accountId: "acc-1",
      userId: "u-1",
      agentId: "g1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("works → 200, for the session's account and the agent of the path", async () => {
    const page = { items: [], nextCursor: null };
    mockExecute.mockResolvedValue(page);
    const { req, res, json } = mockReqRes({
      query: { open: true, limit: 30, accountId: "other", agentId: "other" },
    } as unknown as Partial<Request>);
    await controller.works(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      open: true,
      limit: 30,
      accountId: "acc-1",
      agentId: "g1",
    });
    expect(json).toHaveBeenCalledWith({ ok: true, data: page });
  });

  it("resendWork → 200, with the ids of the path", async () => {
    mockExecute.mockResolvedValue({ id: "w1" });
    const { req, res, status } = mockReqRes({
      params: { id: "g1", workId: "w1" },
    });
    await controller.resendWork(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      userId: "u-1",
      agentId: "g1",
      workId: "w1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("remove → 204", async () => {
    mockExecute.mockResolvedValue(undefined);
    const { req, res, status, send } = mockReqRes();
    await controller.remove(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      userId: "u-1",
      agentId: "g1",
    });
    expect(status).toHaveBeenCalledWith(204);
    expect(send).toHaveBeenCalled();
  });
});
