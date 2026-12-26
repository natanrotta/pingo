import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { Request, Response } from "express";
import { PipelinesController } from "./pipelines.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    body: {},
    params: { id: "p1" },
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
    ...overrides,
  } as unknown as Request;
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status, json, send } as unknown as Response;
  return { req, res, status, json, send };
}

describe("PipelinesController", () => {
  const controller = new PipelinesController();

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue({ id: "p1" });
  });

  it("get → 200 for the session's account", async () => {
    const { req, res, json } = mockReqRes();
    await controller.get(req, res);
    expect(mockExecute.mock.calls[0]?.[0]).toBe("acc-1");
    expect(json).toHaveBeenCalledWith({ ok: true, data: { id: "p1" } });
  });

  it("create → 201, always for the session's account", async () => {
    const { req, res, status } = mockReqRes({
      body: { name: "Vendas", accountId: "x" },
    });
    await controller.create(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      name: "Vendas",
      accountId: "acc-1",
    });
    expect(status).toHaveBeenCalledWith(201);
  });

  it("update → 200 with the id of the path", async () => {
    const { req, res, status } = mockReqRes({ body: { name: "Novo" } });
    await controller.update(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      name: "Novo",
      accountId: "acc-1",
      id: "p1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("setStalled → 200 with the pipeline, for the session's account", async () => {
    const { req, res, status } = mockReqRes({
      body: { days: 7, accountId: "x" },
    });
    await controller.setStalled(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      days: 7,
      accountId: "acc-1",
      id: "p1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("delete → 204", async () => {
    const { req, res, status, send } = mockReqRes();
    await controller.delete(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "p1", userOrigin("u-1"));
    expect(status).toHaveBeenCalledWith(204);
    expect(send).toHaveBeenCalled();
  });

  it("saveStages → 200, the origin of the path and the session's account", async () => {
    const stages = [{ name: "Contato", color: "blue" }];
    const { req, res, status } = mockReqRes({
      body: { stages, accountId: "x" },
    });
    await controller.saveStages(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      stages,
      accountId: "acc-1",
      id: "p1",
      origin: userOrigin("u-1"),
    });
    expect(status).toHaveBeenCalledWith(200);
  });
});
