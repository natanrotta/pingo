import { Request, Response } from "express";
import { EmailTemplatesController } from "./email-templates.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(body: unknown = {}) {
  const req = {
    body,
    params: { id: "t-1" },
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
  } as unknown as Request;
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status, json, send } as unknown as Response;
  return { req, res, status, json, send };
}

describe("EmailTemplatesController", () => {
  const controller = new EmailTemplatesController();

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue({ id: "t-1" });
  });

  it("list → 200", async () => {
    const { req, res, json } = mockReqRes();
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(json).toHaveBeenCalledWith({ ok: true, data: { id: "t-1" } });
  });

  it("get → 200", async () => {
    const { req, res, status } = mockReqRes();
    await controller.get(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "t-1");
    expect(status).toHaveBeenCalledWith(200);
  });

  it("create → 201, always for the session's account", async () => {
    const { req, res, status } = mockReqRes({ name: "A", accountId: "x" });
    await controller.create(req, res);
    expect(mockExecute).toHaveBeenCalledWith({ name: "A", accountId: "acc-1" });
    expect(status).toHaveBeenCalledWith(201);
  });

  it("update → 200", async () => {
    const { req, res, status } = mockReqRes({ subject: "Oi" });
    await controller.update(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      subject: "Oi",
      accountId: "acc-1",
      id: "t-1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("delete → 204", async () => {
    const { req, res, status } = mockReqRes();
    await controller.delete(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "t-1");
    expect(status).toHaveBeenCalledWith(204);
  });

  it("sendTest → 200, to the session's user", async () => {
    const { req, res, status } = mockReqRes({ to: "someone@else.com" });
    await controller.sendTest(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      userId: "u-1",
      templateId: "t-1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });
});
