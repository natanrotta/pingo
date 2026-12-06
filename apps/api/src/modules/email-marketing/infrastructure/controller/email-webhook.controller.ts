import type { Request, Response } from "express";
import { container } from "tsyringe";
import { refuseWebhook } from "@core/http/middlewares/meta-webhook-body.middleware";
import { ReceiveEmailWebhookUseCase } from "@modules/email-marketing/application/use-case/webhook";

/** What a run of refusals' log line says to check (never the secret). */
export const EMAIL_WEBHOOK_HINT =
  "refused MillionSend webhooks: was the webhook registered again after the connection changed?";

/** Standard Webhooks' header, or its `svix-` twin. */
const header = (req: Request, name: string): string | undefined =>
  req.header(`webhook-${name}`) ?? req.header(`svix-${name}`);

/** What MillionSend calls: `POST /api/webhooks/millionsend/:connectionId`. */
export class EmailWebhookController {
  async receive(req: Request, res: Response): Promise<Response> {
    const body: unknown = req.body;
    const answer = await container.resolve(ReceiveEmailWebhookUseCase).execute({
      connectionId: String(req.params["connectionId"]),
      headers: {
        id: header(req, "id"),
        timestamp: header(req, "timestamp"),
        signature: header(req, "signature"),
      },
      // Without a body, the parser leaves an object.
      body: Buffer.isBuffer(body) ? body : Buffer.alloc(0),
    });
    if (answer === "refused") return refuseWebhook(res, EMAIL_WEBHOOK_HINT);
    // MillionSend delivers it again a little later.
    if (answer === "retry") return res.sendStatus(503);
    return res.sendStatus(204);
  }
}
