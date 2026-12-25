import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { Request, Response } from "express";
import { EmailConnectionController } from "./email-connection.controller";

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
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status, json, send } as unknown as Response;
  return { req, res, status, json, send };
}

describe("EmailConnectionController", () => {
  const controller = new EmailConnectionController();

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue({ apiKeyLast4: "3f9a" });
  });

  it("get → 200, null when not connected", async () => {
    mockExecute.mockResolvedValueOnce(null);
    const { req, res, json } = mockReqRes();
    await controller.get(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(json).toHaveBeenCalledWith({ ok: true, data: null });
  });

  it("save → 200, for the session's account, never echoing the key", async () => {
    const { req, res, status, json } = mockReqRes({
      apiKey: "ms_secret_1234",
      fromName: "Cuidda",
      fromEmail: "a@cuidda.digital",
      accountId: "x",
    });
    await controller.save(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      apiKey: "ms_secret_1234",
      fromName: "Cuidda",
      fromEmail: "a@cuidda.digital",
      accountId: "acc-1",
    });
    expect(status).toHaveBeenCalledWith(200);
    expect(JSON.stringify(json.mock.calls)).not.toContain("ms_secret_1234");
  });

  it("updateSender → 200", async () => {
    const { req, res, status } = mockReqRes({ fromName: "Ana" });
    await controller.updateSender(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      fromName: "Ana",
      accountId: "acc-1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("test → 200", async () => {
    const { req, res, status } = mockReqRes();
    await controller.test(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(status).toHaveBeenCalledWith(200);
  });

  it("disconnect → 204", async () => {
    const { req, res, status, send } = mockReqRes();
    await controller.disconnect(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", userOrigin("u-1"));
    expect(status).toHaveBeenCalledWith(204);
    expect(send).toHaveBeenCalled();
  });

  it.each(["registerWebhook", "tracking", "enableTracking"] as const)(
    "%s → 200, for the session's account only",
    async (method) => {
      const { req, res, status, json } = mockReqRes({ accountId: "x" });
      await controller[method](req, res);
      expect(mockExecute).toHaveBeenCalledWith("acc-1");
      expect(status).toHaveBeenCalledWith(200);
      expect(json).toHaveBeenCalledWith({
        ok: true,
        data: { apiKeyLast4: "3f9a" },
      });
    },
  );
});
