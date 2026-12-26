import { Request, Response } from "express";
import { AiActionController } from "./ai-action.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    body: {},
    params: { id: "action-1" },
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
    ...overrides,
  } as unknown as Request;
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const res = { status, json } as unknown as Response;
  return { req, res, status, json };
}

describe("AiActionController", () => {
  const controller = new AiActionController();

  beforeEach(() => vi.clearAllMocks());

  it("list → 200, never for an account of the body", async () => {
    mockExecute.mockResolvedValue({ items: [], nextCursor: null });
    const { req, res, status, json } = mockReqRes({
      body: { tab: "history", accountId: "other" },
    });
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      tab: "history",
      accountId: "acc-1",
    });
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({
      ok: true,
      data: { items: [], nextCursor: null },
    });
  });

  it("get → 200, as the user (no agent filter)", async () => {
    mockExecute.mockResolvedValue({ id: "action-1" });
    const { req, res, status } = mockReqRes();
    await controller.get(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      actionId: "action-1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("get → with the modules of the session, which its work is read with", async () => {
    mockExecute.mockResolvedValue({ id: "action-1" });
    const { req, res } = mockReqRes({
      auth: {
        accountId: "acc-1",
        active: { features: ["AI_ACTIONS", "PIPELINE"] },
      } as unknown as Request["auth"],
    });
    await controller.get(req, res);
    expect(mockExecute).toHaveBeenCalledWith(
      expect.objectContaining({ modules: ["AI_ACTIONS", "PIPELINE"] }),
    );
  });

  it("assume → 200, by the session's user", async () => {
    mockExecute.mockResolvedValue({ id: "action-1" });
    const { req, res, status } = mockReqRes();
    await controller.assume(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      userId: "u-1",
      actionId: "action-1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it.each([
    ["approve", "approved"],
    ["refuse", "refused"],
  ] as const)(
    "%s → 200, decided by the session's user",
    async (method, decision) => {
      mockExecute.mockResolvedValue({ id: "action-1" });
      const { req, res, status } = mockReqRes({ body: { userId: "other" } });
      await controller[method](req, res);
      expect(mockExecute).toHaveBeenCalledWith({
        accountId: "acc-1",
        userId: "u-1",
        actionId: "action-1",
        decision,
      });
      expect(status).toHaveBeenCalledWith(200);
    },
  );

  it("adjust → 200, a no with what to change", async () => {
    mockExecute.mockResolvedValue({ id: "action-1" });
    const { req, res, status } = mockReqRes({ body: { reason: "Menos" } });
    await controller.adjust(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      userId: "u-1",
      actionId: "action-1",
      decision: "refused",
      adjustReason: "Menos",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it.each([
    ["close", {}],
    ["confirm", { answer: "done" }],
    ["retry", { answer: "again" }],
  ] as const)("%s → 200, by the session's user", async (method, answer) => {
    mockExecute.mockResolvedValue({ id: "action-1" });
    const { req, res, status } = mockReqRes({ body: { userId: "other" } });
    await controller[method](req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      userId: "u-1",
      actionId: "action-1",
      ...answer,
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("summary → 200", async () => {
    mockExecute.mockResolvedValue({ pending: 2 });
    const { req, res, json } = mockReqRes();
    await controller.summary(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(json).toHaveBeenCalledWith({ ok: true, data: { pending: 2 } });
  });
});
