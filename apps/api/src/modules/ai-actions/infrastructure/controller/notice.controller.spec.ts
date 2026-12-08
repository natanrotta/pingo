import { Request, Response } from "express";
import { NoticeController } from "./notice.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(body: unknown = {}) {
  const req = {
    body,
    params: {},
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
  } as unknown as Request;
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const setHeader = vi.fn();
  const res = { status, json, setHeader } as unknown as Response;
  return { req, res, status, json, setHeader };
}

describe("NoticeController", () => {
  const controller = new NoticeController();
  const SETTINGS = { phone: null };

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue(SETTINGS);
  });

  it("get → 200, of the session's account", async () => {
    const { req, res, status, json } = mockReqRes();
    await controller.get(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ ok: true, data: SETTINGS });
  });

  it("update → 200 with the validated body", async () => {
    const { req, res, status } = mockReqRes({ approvalsOn: false });
    await controller.update(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", { approvalsOn: false });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("connectNotifier and removeNotifier → 200, as the session's user", async () => {
    for (const method of ["connectNotifier", "removeNotifier"] as const) {
      const { req, res, status } = mockReqRes();
      await controller[method](req, res);
      expect(mockExecute).toHaveBeenLastCalledWith("acc-1", "u-1");
      expect(status).toHaveBeenCalledWith(200);
    }
  });

  it("notifierQr → 200, never kept by a cache", async () => {
    mockExecute.mockResolvedValue({ status: "QR_PENDING", qr: "2@qr" });
    const { req, res, json, setHeader } = mockReqRes();
    await controller.notifierQr(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(json).toHaveBeenCalledWith({
      ok: true,
      data: { status: "QR_PENDING", qr: "2@qr" },
    });
  });

  it("sendCode → 200, never for an account of the body", async () => {
    const { req, res, status } = mockReqRes({
      phone: "5511999990000",
      accountId: "other",
    });
    await controller.sendCode(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      userId: "u-1",
      phone: "5511999990000",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("confirmCode → 200, as who typed it", async () => {
    const { req, res, status } = mockReqRes({ code: "123456" });
    await controller.confirmCode(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      userId: "u-1",
      code: "123456",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("preview → 200", async () => {
    mockExecute.mockResolvedValue({ text: "…" });
    const { req, res, json } = mockReqRes({ type: "approval" });
    await controller.preview(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", { type: "approval" });
    expect(json).toHaveBeenCalledWith({ ok: true, data: { text: "…" } });
  });
});
