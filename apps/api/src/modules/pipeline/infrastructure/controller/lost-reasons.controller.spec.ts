import { Request, Response } from "express";
import { LostReasonsController } from "./lost-reasons.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    body: {},
    query: {},
    params: {},
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
    ...overrides,
  } as unknown as Request;
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const res = { status, json } as unknown as Response;
  return { req, res, status, json };
}

describe("LostReasonsController", () => {
  const controller = new LostReasonsController();

  beforeEach(() => vi.clearAllMocks());

  it("list → 200 with the page, for the session's account only", async () => {
    const page = { reasons: [], nextCursor: null };
    mockExecute.mockResolvedValue(page);
    const { req, res, status, json } = mockReqRes({
      query: { search: "pre", limit: 20, accountId: "other" } as never,
    });
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      search: "pre",
      limit: 20,
      accountId: "acc-1",
    });
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ ok: true, data: page });
  });

  it("create → 201 when made, 200 with the one that had the label", async () => {
    const reason = { id: "r1", label: "Preço" };
    const { req, res, status, json } = mockReqRes({
      body: { label: "Preço", accountId: "other" },
    });
    mockExecute.mockResolvedValueOnce({ reason, created: true });
    await controller.create(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      label: "Preço",
      accountId: "acc-1",
    });
    expect(status).toHaveBeenLastCalledWith(201);
    expect(json).toHaveBeenLastCalledWith({ ok: true, data: reason });

    mockExecute.mockResolvedValueOnce({ reason, created: false });
    await controller.create(req, res);
    expect(status).toHaveBeenLastCalledWith(200);
    expect(json).toHaveBeenLastCalledWith({ ok: true, data: reason });
  });
});
