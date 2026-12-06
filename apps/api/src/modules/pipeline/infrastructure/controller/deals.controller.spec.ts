import { Request, Response } from "express";
import { DealsController } from "./deals.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    body: {},
    params: { id: "x1" },
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
    ...overrides,
  } as unknown as Request;
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status, json, send } as unknown as Response;
  return { req, res, status, json, send };
}

describe("DealsController", () => {
  const controller = new DealsController();

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue({ id: "d1" });
  });

  it("board → 200 with the filter of the body", async () => {
    const { req, res, json } = mockReqRes({ body: { search: "ana" } });
    await controller.board(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      id: "x1",
      filter: { search: "ana" },
    });
    expect(json).toHaveBeenCalledWith({ ok: true, data: { id: "d1" } });
  });

  it("list and create → the origin of the path, always the session's account", async () => {
    const { req, res, status } = mockReqRes({
      body: { stageId: "s1", accountId: "other" },
    });
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenLastCalledWith({
      stageId: "s1",
      accountId: "acc-1",
      pipelineId: "x1",
    });
    expect(status).toHaveBeenLastCalledWith(200);
    await controller.create(req, res);
    expect(mockExecute).toHaveBeenLastCalledWith({
      stageId: "s1",
      accountId: "acc-1",
      pipelineId: "x1",
    });
    expect(status).toHaveBeenLastCalledWith(201);
  });

  it("import and contacts → 200 for the origin of the path, the session's account", async () => {
    const { req, res, status } = mockReqRes({
      body: { stageId: "s1", contactIds: ["c1"], accountId: "other" },
    });
    await controller.import(req, res);
    expect(mockExecute).toHaveBeenLastCalledWith({
      stageId: "s1",
      contactIds: ["c1"],
      accountId: "acc-1",
      pipelineId: "x1",
    });
    expect(status).toHaveBeenLastCalledWith(200);
    await controller.contacts(req, res);
    expect(mockExecute).toHaveBeenLastCalledWith(
      expect.objectContaining({ accountId: "acc-1", pipelineId: "x1" }),
    );
    expect(status).toHaveBeenLastCalledWith(200);
  });

  it("get, status and tags → 200 for the deal of the path", async () => {
    const { req, res, status } = mockReqRes({ body: { status: "WON" } });
    await controller.get(req, res);
    expect(mockExecute).toHaveBeenLastCalledWith("acc-1", "x1");
    await controller.updateStatus(req, res);
    expect(mockExecute).toHaveBeenLastCalledWith({
      status: "WON",
      accountId: "acc-1",
      id: "x1",
    });
    await controller.setTags(
      { ...req, body: { tagIds: ["t1"] } } as unknown as Request,
      res,
    );
    expect(mockExecute).toHaveBeenLastCalledWith({
      tagIds: ["t1"],
      accountId: "acc-1",
      id: "x1",
    });
    await controller.move(
      { ...req, body: { stageId: "s1", beforeId: "x2" } } as unknown as Request,
      res,
    );
    expect(mockExecute).toHaveBeenLastCalledWith({
      stageId: "s1",
      beforeId: "x2",
      accountId: "acc-1",
      id: "x1",
    });
    expect(status).toHaveBeenCalledTimes(4);
    expect(status).toHaveBeenLastCalledWith(200);
  });

  it("delete → 204, and lost reasons → 200 for the account", async () => {
    const { req, res, status, send } = mockReqRes();
    await controller.delete(req, res);
    expect(mockExecute).toHaveBeenLastCalledWith("acc-1", "x1");
    expect(status).toHaveBeenLastCalledWith(204);
    expect(send).toHaveBeenCalled();
    await controller.lostReasons(req, res);
    expect(mockExecute).toHaveBeenLastCalledWith("acc-1");
  });
});
