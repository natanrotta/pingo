import { Request, Response } from "express";
import { TagsController } from "./tags.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    body: {},
    params: { id: "t1" },
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
    ...overrides,
  } as unknown as Request;
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status, json, send } as unknown as Response;
  return { req, res, status, json, send };
}

describe("TagsController", () => {
  const controller = new TagsController();

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue({ id: "t1" });
  });

  it("only returns picker fields to a contact editor", async () => {
    const { req, res, json } = mockReqRes();
    req.auth.active = {
      id: "acc-1",
      name: "A",
      role: "USER",
      owner: false,
      features: ["CONTACTS"],
      tagOptions: true,
    };
    const option = { id: "t1", label: "VIP", color: "blue" };
    mockExecute.mockResolvedValue([{ ...option, contactCount: 88 }]);
    await controller.list(req, res);
    expect(json).toHaveBeenCalledWith({ ok: true, data: [option] });
  });
  it("list → 200", async () => {
    const { req, res, json } = mockReqRes();
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(json).toHaveBeenCalledWith({ ok: true, data: { id: "t1" } });
  });

  it("page → 200 with the query, always for the session's account", async () => {
    const { req, res, status, json } = mockReqRes({
      query: { search: "vi", limit: 20, accountId: "x" } as never,
    });
    await controller.page(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      search: "vi",
      limit: 20,
      accountId: "acc-1",
    });
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ ok: true, data: { id: "t1" } });
  });

  it("create → 201, always for the session's account", async () => {
    const { req, res, status } = mockReqRes({
      body: { label: "Lead", color: "blue", accountId: "x" },
    });
    await controller.create(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      label: "Lead",
      color: "blue",
      accountId: "acc-1",
    });
    expect(status).toHaveBeenCalledWith(201);
  });

  it("update → 200", async () => {
    const { req, res, status } = mockReqRes({ body: { color: "red" } });
    await controller.update(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      color: "red",
      accountId: "acc-1",
      id: "t1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("delete → 204", async () => {
    const { req, res, status } = mockReqRes();
    await controller.delete(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "t1");
    expect(status).toHaveBeenCalledWith(204);
  });
});
