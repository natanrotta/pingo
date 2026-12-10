import type { NextFunction, Request, Response } from "express";
import { ErrorCodes } from "@shared/error/error-codes";
import {
  pipelineWebhookRateLimitKey,
  readPipelineWebhookBody,
} from "./pipeline-webhook.middleware";

vi.mock("@core/http/middlewares/rate-limit-store", () => ({
  createRateLimitStore: () => undefined,
}));

/** A request whose body arrives as these bytes. */
async function read(
  raw: string,
  contentType = "application/json",
): Promise<{ req: Request; error: unknown }> {
  const { Readable } = await import("node:stream");
  const stream = Readable.from([Buffer.from(raw)]) as unknown as Request;
  Object.assign(stream, {
    headers: {
      "content-type": contentType,
      "content-length": String(Buffer.byteLength(raw)),
    },
  });
  return new Promise((resolve) => {
    readPipelineWebhookBody(
      stream,
      {} as Response,
      ((error?: unknown) => resolve({ req: stream, error })) as NextFunction,
    );
  });
}

describe("readPipelineWebhookBody", () => {
  it("parses a JSON object, whatever the content type says", async () => {
    const json = await read('{"email":"a@b.co"}');
    expect(json.error).toBeUndefined();
    expect(json.req.body).toEqual({ email: "a@b.co" });
    const text = await read('{"email":"a@b.co"}', "text/plain");
    expect(text.req.body).toEqual({ email: "a@b.co" });
  });

  it("answers PIPELINE_WEBHOOK_PAYLOAD_INVALID for what does not parse, never quoting it", async () => {
    const { error } = await read("nome=Ana&telefone=48991023381");
    expect(error).toMatchObject({
      code: ErrorCodes.PIPELINE_WEBHOOK_PAYLOAD_INVALID,
      statusCode: 422,
    });
    expect(String((error as Error).message)).not.toContain("Ana");
  });

  it("answers the same for a body past 64 KB", async () => {
    const { error } = await read(
      JSON.stringify({ blob: "x".repeat(70 * 1024) }),
    );
    expect(error).toMatchObject({
      code: ErrorCodes.PIPELINE_WEBHOOK_PAYLOAD_INVALID,
    });
  });
});

describe("pipelineWebhookRateLimitKey", () => {
  const key = (publicId: string) =>
    pipelineWebhookRateLimitKey({ params: { publicId } } as unknown as Request);

  it("is the public id, so each webhook has its own budget", () => {
    expect(key("wh_AbCdEfGhIjKlMnOp")).toBe("wh_AbCdEfGhIjKlMnOp");
  });

  it("puts whatever is not a public id in one key", () => {
    expect(key("anything")).toBe("invalid");
    expect(key("wh_short")).toBe("invalid");
  });
});
