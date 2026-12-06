import type { Request, Response } from "express";
import {
  EMAIL_WEBHOOK_HINT,
  EmailWebhookController,
} from "./email-webhook.controller";

const execute = vi.fn();
const warn = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute, warn })) },
}));

function setup(headers: Record<string, string>, body: unknown) {
  const req = {
    params: { connectionId: "conn-1" },
    body,
    header: (name: string) => headers[name],
  } as unknown as Request;
  const res = { sendStatus: vi.fn().mockReturnThis() };
  return { req, res, response: res as unknown as Response };
}

describe("EmailWebhookController", () => {
  const controller = new EmailWebhookController();
  const body = Buffer.from('{"type":"email.sent"}');

  beforeEach(() => {
    execute.mockReset().mockResolvedValue("done");
    warn.mockReset();
  });

  it("hands the raw body and the Standard Webhooks headers over, and answers 204", async () => {
    const { req, res, response } = setup(
      {
        "webhook-id": "msg_1",
        "webhook-timestamp": "1700000000",
        "webhook-signature": "v1,abc",
      },
      body,
    );
    await controller.receive(req, response);
    expect(execute).toHaveBeenCalledWith({
      connectionId: "conn-1",
      headers: { id: "msg_1", timestamp: "1700000000", signature: "v1,abc" },
      body,
    });
    expect(res.sendStatus).toHaveBeenCalledWith(204);
  });

  it("reads the svix- twins of the headers", async () => {
    const { req, response } = setup(
      { "svix-id": "msg_2", "svix-timestamp": "1", "svix-signature": "v1,x" },
      body,
    );
    await controller.receive(req, response);
    expect(execute.mock.calls[0]![0].headers).toEqual({
      id: "msg_2",
      timestamp: "1",
      signature: "v1,x",
    });
  });

  it("gives an empty body when none was read", async () => {
    const { req, response } = setup({}, {});
    await controller.receive(req, response);
    expect(execute.mock.calls[0]![0].body).toEqual(Buffer.alloc(0));
  });

  it("refuses with a bare 401, and says what to check once", async () => {
    execute.mockResolvedValue("refused");
    const { req, res, response } = setup({}, body);
    await controller.receive(req, response);
    expect(res.sendStatus).toHaveBeenCalledWith(401);
    expect(warn).toHaveBeenCalledWith({}, EMAIL_WEBHOOK_HINT);
  });

  it("asks MillionSend to deliver again with a 503", async () => {
    execute.mockResolvedValue("retry");
    const { req, res, response } = setup({}, body);
    await controller.receive(req, response);
    expect(res.sendStatus).toHaveBeenCalledWith(503);
  });
});
