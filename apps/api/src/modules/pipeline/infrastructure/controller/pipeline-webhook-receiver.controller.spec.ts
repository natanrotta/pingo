import { Request, Response } from "express";
import { PipelineWebhookReceiverController } from "./pipeline-webhook-receiver.controller";

const mockExecute = vi.fn();

vi.mock("tsyringe", async (importOriginal) => ({
  ...((await importOriginal()) as object),
  container: { resolve: vi.fn(() => ({ execute: mockExecute })) },
}));

function mockReqRes(
  headers: Record<string, string> = {},
  query: Record<string, unknown> = {},
) {
  const req = {
    body: { email: "a@b.co" },
    query,
    params: { publicId: "wh_0123456789abcdef" },
    header: (name: string) => headers[name.toLowerCase()],
  } as unknown as Request;
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const res = { status, json } as unknown as Response;
  return { req, res, status, json };
}

describe("PipelineWebhookReceiverController", () => {
  const controller = new PipelineWebhookReceiverController();
  const receipt = {
    contactId: "c-1",
    contactCreated: true,
    dealId: null,
    dealCreated: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockExecute.mockResolvedValue(receipt);
  });

  it("→ 201 with the receipt, passing the public id and the body as they came", async () => {
    const { req, res, status, json } = mockReqRes();
    await controller.receive(req, res);
    expect(mockExecute).toHaveBeenCalledWith({
      publicId: "wh_0123456789abcdef",
      token: null,
      payload: { email: "a@b.co" },
    });
    expect(status).toHaveBeenCalledWith(201);
    expect(json).toHaveBeenCalledWith({ ok: true, data: receipt });
  });

  it("takes the token from `Authorization: Bearer`, before the query's", async () => {
    const { req, res } = mockReqRes(
      { authorization: "Bearer whsec_header" },
      { token: "whsec_query" },
    );
    await controller.receive(req, res);
    expect(mockExecute.mock.calls[0]![0].token).toBe("whsec_header");
  });

  it("takes the token from `?token=` when no bearer came", async () => {
    const { req, res } = mockReqRes(
      { authorization: "Basic abc" },
      { token: "whsec_query" },
    );
    await controller.receive(req, res);
    expect(mockExecute.mock.calls[0]![0].token).toBe("whsec_query");
  });

  it("ignores a token query that is not one string", async () => {
    const { req, res } = mockReqRes({}, { token: ["a", "b"] });
    await controller.receive(req, res);
    expect(mockExecute.mock.calls[0]![0].token).toBeNull();
  });
});
