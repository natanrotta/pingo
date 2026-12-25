import { Request, Response } from "express";
import { ScheduledMessageController } from "./scheduled-message.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: {
    resolve: vi.fn(() => ({ execute: mockExecute })),
  },
}));

function mockReqRes(overrides: Partial<Request> = {}) {
  const req = {
    body: {},
    params: { id: "c1" },
    locale: "en",
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
    ...overrides,
  } as unknown as Request;
  const json = vi.fn();
  const send = vi.fn();
  const res = { json, send } as unknown as Response;
  const status = vi.fn().mockReturnValue(res);
  (res as { status: unknown }).status = status;
  return { req, res, status, json, send };
}

describe("ScheduledMessageController", () => {
  const controller = new ScheduledMessageController();

  beforeEach(() => vi.clearAllMocks());

  it("create schedules for the chat of the path, as the session's user (201)", async () => {
    mockExecute.mockResolvedValue({ id: "s1" });
    const body = { body: "oi", scheduledAt: new Date() };
    const { req, res, status, json } = mockReqRes({ body });

    await controller.create(req, res);

    expect(mockExecute).toHaveBeenCalledWith(
      {
        accountId: "acc-1",
        author: { type: "user", userId: "u-1" },
        chatId: "c1",
        language: "en",
      },
      body,
    );
    expect(status).toHaveBeenCalledWith(201);
    expect(json).toHaveBeenCalledWith({ ok: true, data: { id: "s1" } });
  });

  it("list is scoped to the session's account, in the request's language", async () => {
    mockExecute.mockResolvedValue({ items: [] });
    const { req, res, status, json } = mockReqRes();

    await controller.list(req, res);

    expect(mockExecute).toHaveBeenCalledWith("acc-1", "c1", "en");
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ ok: true, data: { items: [] } });
  });

  it("falls back to the user's language when the request names none", async () => {
    mockExecute.mockResolvedValue({ items: [] });
    const { req, res } = mockReqRes({ locale: "" } as Partial<Request>);

    await controller.list(req, res);

    expect(mockExecute).toHaveBeenCalledWith("acc-1", "c1", "pt-BR");
  });

  it("update changes the scheduled message of the path (200)", async () => {
    mockExecute.mockResolvedValue({ id: "s1", body: "novo" });
    const body = { body: "novo" };
    const { req, res, status, json } = mockReqRes({
      body,
      params: { id: "s1" },
    });

    await controller.update(req, res);

    expect(mockExecute).toHaveBeenCalledWith(
      { accountId: "acc-1", id: "s1", language: "en" },
      body,
    );
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({
      ok: true,
      data: { id: "s1", body: "novo" },
    });
  });

  it("cancel answers with no body (204)", async () => {
    mockExecute.mockResolvedValue(undefined);
    const { req, res, status, send } = mockReqRes({ params: { id: "s1" } });

    await controller.cancel(req, res);

    expect(mockExecute).toHaveBeenCalledWith("acc-1", "s1", {
      actor: { type: "user", userId: "u-1" },
      source: "dashboard",
    });
    expect(status).toHaveBeenCalledWith(204);
    expect(send).toHaveBeenCalledWith();
  });
});
