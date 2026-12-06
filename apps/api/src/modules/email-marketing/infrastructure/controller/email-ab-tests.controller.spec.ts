import { Request, Response } from "express";
import { EmailAbTestsController } from "./email-ab-tests.controller";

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
  return { req, res, status, send };
}

describe("EmailAbTestsController", () => {
  const controller = new EmailAbTestsController();

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue({ ok: 1 });
  });

  it("list → 200", async () => {
    const { req, res, status } = mockReqRes();
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(status).toHaveBeenCalledWith(200);
  });

  it("rename → 204", async () => {
    const { req, res, status } = mockReqRes({ name: "Assunto" });
    await controller.rename(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "t-1", "Assunto");
    expect(status).toHaveBeenCalledWith(204);
  });

  it("split → 200 with the audience", async () => {
    const audience = { kind: "filter", tagIds: ["x"] };
    const { req, res, status } = mockReqRes({ audience });
    await controller.split(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "t-1", audience);
    expect(status).toHaveBeenCalledWith(200);
  });

  it("taken → 200", async () => {
    const body = { contactIds: ["a"] };
    const { req, res, status } = mockReqRes(body);
    await controller.taken(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "t-1", body);
    expect(status).toHaveBeenCalledWith(200);
  });
});
