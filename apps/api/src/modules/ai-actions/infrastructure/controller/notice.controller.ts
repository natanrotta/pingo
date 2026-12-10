import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  ConfirmNoticeCodeUseCase,
  ConnectNotifierUseCase,
  DisconnectNotifierUseCase,
  GetNoticeSettingsUseCase,
  GetNotifierQrUseCase,
  PreviewNoticeUseCase,
  SendNoticeCodeUseCase,
  UpdateNoticeSettingsUseCase,
} from "@modules/ai-actions/application/use-case/notices";

/** Avisos e aprovação pelo WhatsApp: the notifier, the user's number, the
 *  message and what is told. Always of the session's account. */
export class NoticeController {
  async get(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(GetNoticeSettingsUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(UpdateNoticeSettingsUseCase)
      .execute(req.auth.accountId, req.body);
    return res.status(200).json({ ok: true, data });
  }

  async connectNotifier(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ConnectNotifierUseCase)
      .execute(req.auth.accountId, req.auth.userId);
    return res.status(200).json({ ok: true, data });
  }

  async notifierQr(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(GetNotifierQrUseCase)
      .execute(req.auth.accountId);
    // The QR pairs a phone: it is never kept by a cache.
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ ok: true, data });
  }

  async removeNotifier(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(DisconnectNotifierUseCase)
      .execute(req.auth.accountId, req.auth.userId);
    return res.status(200).json({ ok: true, data });
  }

  async sendCode(req: Request, res: Response): Promise<Response> {
    const { phone } = req.body as { phone: string };
    const data = await container.resolve(SendNoticeCodeUseCase).execute({
      accountId: req.auth.accountId,
      userId: req.auth.userId,
      phone,
    });
    return res.status(200).json({ ok: true, data });
  }

  async confirmCode(req: Request, res: Response): Promise<Response> {
    const { code } = req.body as { code: string };
    const data = await container.resolve(ConfirmNoticeCodeUseCase).execute({
      accountId: req.auth.accountId,
      userId: req.auth.userId,
      code,
    });
    return res.status(200).json({ ok: true, data });
  }

  async preview(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(PreviewNoticeUseCase)
      .execute(req.auth.accountId, req.body);
    return res.status(200).json({ ok: true, data });
  }
}
