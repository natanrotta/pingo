import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { Request, Response } from "express";
import { EmailCampaignsController } from "./email-campaigns.controller";

const mockExecute = vi.fn();
const mockInfo = vi.hoisted(() => vi.fn());

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: {
    resolve: vi.fn(() => ({ execute: mockExecute, info: mockInfo })),
  },
}));

function mockReqRes(body: unknown = {}, query: unknown = {}) {
  const req = {
    body,
    query,
    params: { id: "c-1" },
    auth: { userId: "u-1", accountId: "acc-1", language: "pt-BR" },
  } as unknown as Request;
  const json = vi.fn();
  const send = vi.fn();
  const status = vi.fn().mockReturnValue({ json, send });
  const res = { status, json, send } as unknown as Response;
  return { req, res, status, json };
}

describe("EmailCampaignsController", () => {
  const controller = new EmailCampaignsController();

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue({ id: "c-1" });
  });

  it("quota → 200 for the session's account", async () => {
    const { req, res, json } = mockReqRes();
    await controller.quota(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1");
    expect(json).toHaveBeenCalledWith({ ok: true, data: { id: "c-1" } });
  });

  it("list → 200 with the status filter", async () => {
    const { req, res, status } = mockReqRes({}, { status: "SENDING" });
    await controller.list(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", { status: "SENDING" });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("create → 201, never another account", async () => {
    const body = { name: "A", accountId: "x" };
    const { req, res, status } = mockReqRes(body);
    await controller.create(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", body, userOrigin("u-1"));
    expect(status).toHaveBeenCalledWith(201);
  });

  it("preview → 200", async () => {
    const body = { audience: { kind: "filter" } };
    const { req, res, status } = mockReqRes(body);
    await controller.preview(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", body);
    expect(status).toHaveBeenCalledWith(200);
  });

  it("update → 200", async () => {
    const { req, res, status } = mockReqRes({ name: "B" });
    await controller.update(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "c-1", { name: "B" });
    expect(status).toHaveBeenCalledWith(200);
  });

  it("recipients → 200 with the page query", async () => {
    const query = { limit: 50, status: "SENT" };
    const { req, res, status } = mockReqRes({}, query);
    await controller.recipients(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "c-1", query);
    expect(status).toHaveBeenCalledWith(200);
  });

  it("schedule → 200 with the time", async () => {
    const at = new Date("2026-02-01T12:00:00Z");
    const { req, res, status } = mockReqRes({ scheduledAt: at });
    await controller.schedule(req, res);
    expect(mockExecute).toHaveBeenCalledWith("acc-1", "c-1", at);
    expect(status).toHaveBeenCalledWith(200);
  });

  it.each(["start", "pause", "resume"] as const)(
    "%s → 200, by the user of the session",
    async (action) => {
      const { req, res, status } = mockReqRes();
      await controller[action](req, res);
      expect(mockExecute).toHaveBeenCalledWith(
        "acc-1",
        "c-1",
        userOrigin("u-1"),
      );
      expect(status).toHaveBeenCalledWith(200);
    },
  );

  it.each(["get", "contactEmails", "unschedule", "cancel"] as const)(
    "%s → 200 for the campaign of the session's account",
    async (action) => {
      const { req, res, status } = mockReqRes();
      await controller[action](req, res);
      expect(mockExecute).toHaveBeenCalledWith("acc-1", "c-1");
      expect(status).toHaveBeenCalledWith(200);
    },
  );

  it.each(["start", "unschedule", "pause", "resume", "cancel"] as const)(
    "%s logs who did it, with ids only",
    async (action) => {
      const { req, res } = mockReqRes();
      await controller[action](req, res);
      expect(mockInfo).toHaveBeenCalledExactlyOnceWith(
        { accountId: "acc-1", userId: "u-1", campaignId: "c-1", action },
        "e-mail campaign action",
      );
    },
  );

  it("schedule logs the action; get logs nothing", async () => {
    const scheduled = mockReqRes({ scheduledAt: new Date() });
    await controller.schedule(scheduled.req, scheduled.res);
    expect(mockInfo).toHaveBeenCalledWith(
      expect.objectContaining({ action: "schedule" }),
      "e-mail campaign action",
    );
    mockInfo.mockClear();
    const { req, res } = mockReqRes();
    await controller.get(req, res);
    expect(mockInfo).not.toHaveBeenCalled();
  });
});
