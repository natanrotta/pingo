import { Request, Response } from "express";
import { PipelineWebhooksController } from "./pipeline-webhooks.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    body: {},
    query: {},
    params: { id: "x-1" },
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
    ...overrides,
  } as unknown as Request;
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status, json } as unknown as Response;
  return { req, res, status, json, send };
}

describe("PipelineWebhooksController", () => {
  const controller = new PipelineWebhooksController();
  const webhook = { id: "w-1", name: "Site" };

  beforeEach(() => vi.clearAllMocks());

  it("list → 200 with the pipeline's webhooks, for the session's account", async () => {
    mockExecute.mockResolvedValue({ webhooks: [webhook] });
    const { req, res, status, json } = mockReqRes();
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "x-1");
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({
      ok: true,
      data: { webhooks: [webhook] },
    });
  });

  it("create → 201, in the URL's pipeline, never the body's account or pipeline", async () => {
    mockExecute.mockResolvedValue(webhook);
    const { req, res, status, json } = mockReqRes({
      body: { name: "Site", pipelineId: "other", accountId: "other" },
    });
    await controller.create(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      name: "Site",
      pipelineId: "x-1",
      accountId: "acc-1",
    });
    expect(status).toHaveBeenCalledWith(201);
    expect(json).toHaveBeenCalledWith({ ok: true, data: webhook });
  });

  it("update → 200 with the whole form, a move included", async () => {
    mockExecute.mockResolvedValue(webhook);
    const { req, res, status } = mockReqRes({
      body: { name: "Site", pipelineId: "p-2", accountId: "other" },
    });
    await controller.update(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      name: "Site",
      pipelineId: "p-2",
      accountId: "acc-1",
      id: "x-1",
    });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("setActive → 200 with the webhook", async () => {
    mockExecute.mockResolvedValue(webhook);
    const { req, res, status, json } = mockReqRes({
      body: { isActive: false },
    });
    await controller.setActive(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      id: "x-1",
      isActive: false,
    });
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ ok: true, data: webhook });
  });

  it("setAssignee → 200 with the webhook, only the assignee of the body", async () => {
    mockExecute.mockResolvedValue(webhook);
    const { req, res, status, json } = mockReqRes({
      body: { assignee: null, accountId: "other" },
    });
    await controller.setAssignee(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      id: "x-1",
      assignee: null,
    });
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ ok: true, data: webhook });
  });

  it("listAssignees → 200 for the session's account", async () => {
    mockExecute.mockResolvedValue({ assignees: [] });
    const { req, res, json } = mockReqRes();
    await controller.listAssignees(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(json).toHaveBeenCalledWith({ ok: true, data: { assignees: [] } });
  });

  it("delete → 204", async () => {
    mockExecute.mockResolvedValue(undefined);
    const { req, res, status, send } = mockReqRes();
    await controller.delete(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "x-1");
    expect(status).toHaveBeenCalledWith(204);
    expect(send).toHaveBeenCalled();
  });

  it("test → 200 with the dry run of the payload", async () => {
    const result = { error: null };
    mockExecute.mockResolvedValue(result);
    const { req, res, status, json } = mockReqRes({
      body: { payload: { email: "a@b.co" } },
    });
    await controller.test(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      accountId: "acc-1",
      id: "x-1",
      payload: { email: "a@b.co" },
    });
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ ok: true, data: result });
  });
});
