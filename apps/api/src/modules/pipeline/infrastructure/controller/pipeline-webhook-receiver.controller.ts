import { Request, Response } from "express";
import { container } from "tsyringe";
import { ReceivePipelineWebhookUseCase } from "@modules/pipeline/application/use-case/webhooks";

const BEARER = /^Bearer\s+(\S+)$/i;

/** The header's token, else the query's (for senders that only take a URL). */
function tokenOf(req: Request): string | null {
  const header = BEARER.exec(req.header("authorization") ?? "")?.[1];
  if (header) return header;
  const query = req.query["token"];
  return typeof query === "string" && query ? query : null;
}

/** The public URL of a pipeline's webhook: no session, no cookie. */
export class PipelineWebhookReceiverController {
  async receive(req: Request, res: Response): Promise<Response> {
    const { publicId } = req.params as { publicId: string };
    const key = req.header("Idempotency-Key");
    const data = await container
      .resolve(ReceivePipelineWebhookUseCase)
      .execute({
        publicId,
        token: tokenOf(req),
        payload: req.body,
        ...(key !== undefined && { idempotencyKey: key }),
      });
    return res.status(201).json({ ok: true, data });
  }
}
