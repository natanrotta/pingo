import { Request, Response } from "express";
import { container } from "tsyringe";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import {
  DisconnectEmailConnectionUseCase,
  EnableEmailTrackingUseCase,
  GetEmailConnectionUseCase,
  GetEmailTrackingUseCase,
  RegisterEmailWebhookUseCase,
  SaveEmailConnectionUseCase,
  TestEmailConnectionUseCase,
  UpdateEmailSenderUseCase,
} from "@modules/email-marketing/application/use-case/connection";

/** The account's MillionSend connection. */
export class EmailConnectionController {
  async get(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(GetEmailConnectionUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async save(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(SaveEmailConnectionUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId });
    return res.status(200).json({ ok: true, data });
  }

  async updateSender(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(UpdateEmailSenderUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId });
    return res.status(200).json({ ok: true, data });
  }

  async test(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(TestEmailConnectionUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async disconnect(req: Request, res: Response): Promise<Response> {
    await container
      .resolve(DisconnectEmailConnectionUseCase)
      .execute(req.auth.accountId, userOrigin(req.auth.userId));
    return res.status(204).send();
  }

  /** "Registrar de novo": a new webhook, with a new secret. */
  async registerWebhook(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(RegisterEmailWebhookUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async tracking(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(GetEmailTrackingUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async enableTracking(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(EnableEmailTrackingUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }
}
