import type { Request, Response } from "express";
import { CustomFieldTemplatesController } from "./custom-field-templates.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

describe("CustomFieldTemplatesController", () => {
  const controller = new CustomFieldTemplatesController();
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status } as unknown as Response;
  // The account always comes from the session, never from the body.
  const req = {
    params: { id: "t1" },
    body: { name: "Dados", accountId: "x", id: "x" },
    auth: { accountId: "acc-1" },
  } as unknown as Request;

  beforeEach(() => {
    vi.clearAllMocks();
    status.mockReturnValue({ json, send });
    mockExecute.mockResolvedValue({ id: "t1" });
  });

  it.each([
    ["list", 200, ["acc-1"]],
    ["get", 200, ["acc-1", "t1"]],
    ["create", 201, [{ name: "Dados", accountId: "acc-1", id: "x" }]],
    ["update", 200, [{ name: "Dados", accountId: "acc-1", id: "t1" }]],
    ["apply", 202, ["acc-1", "t1"]],
    ["archive", 200, ["acc-1", "t1", true]],
    ["unarchive", 200, ["acc-1", "t1", false]],
  ] as const)("%s → %i", async (method, code, args) => {
    await controller[method](req, res);
    expect(mockExecute).toHaveBeenCalledWith(...args);
    expect(status).toHaveBeenCalledWith(code);
    expect(json).toHaveBeenCalledWith({ ok: true, data: { id: "t1" } });
  });

  it("delete → 204", async () => {
    await controller.delete(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "t1");
    expect(status).toHaveBeenCalledWith(204);
    expect(send).toHaveBeenCalled();
  });
});
