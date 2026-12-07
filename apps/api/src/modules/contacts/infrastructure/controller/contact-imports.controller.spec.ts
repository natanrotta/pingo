import { Request, Response } from "express";
import { ErrorCodes } from "@shared/error/error-codes";
import { ContactImportsController } from "./contact-imports.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    body: {},
    query: {},
    params: { id: "i1" },
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
    ...overrides,
  } as unknown as Request;
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status, json, send } as unknown as Response;
  return { req, res, status, json, send };
}

describe("ContactImportsController", () => {
  const controller = new ContactImportsController();

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue({ id: "i1" });
  });

  it("create → 201 with the uploaded file", async () => {
    const buffer = Buffer.from("e\n1");
    const { req, res, status, json } = mockReqRes({
      file: { originalname: "lista.csv", buffer } as Express.Multer.File,
    });
    await controller.create(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      fileName: "lista.csv",
      file: buffer,
    });
    expect(status).toHaveBeenCalledWith(201);
    expect(json).toHaveBeenCalledWith({ ok: true, data: { id: "i1" } });
  });

  it("create without a file → 400 FILE_REQUIRED", async () => {
    const { req, res } = mockReqRes();
    await expect(controller.create(req, res)).rejects.toMatchObject({
      code: ErrorCodes.FILE_REQUIRED,
    });
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it("start → 200 with the mapping, for the session's account", async () => {
    const { req, res, status } = mockReqRes({
      body: { mapping: { Email: "email" } },
    });
    await controller.start(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      id: "i1",
      mapping: { Email: "email" },
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("active → 200", async () => {
    const { req, res, status } = mockReqRes();
    await controller.active(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(status).toHaveBeenCalledWith(200);
  });

  it("list → 200, always for the session's account", async () => {
    const { req, res } = mockReqRes({
      query: { limit: 5, accountId: "x" } as never,
    });
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenCalledWith({ limit: 5, accountId: "acc-1" });
  });

  it.each(["get", "cancel"] as const)("%s → 200", async (action) => {
    const { req, res, status } = mockReqRes();
    await controller[action](req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "i1");
    expect(status).toHaveBeenCalledWith(200);
  });

  it("delete → 204", async () => {
    const { req, res, status, send } = mockReqRes();
    await controller.delete(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "i1");
    expect(status).toHaveBeenCalledWith(204);
    expect(send).toHaveBeenCalled();
  });
});
