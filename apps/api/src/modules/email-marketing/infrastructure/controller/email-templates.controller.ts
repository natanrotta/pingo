import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  CreateEmailTemplateUseCase,
  DeleteEmailTemplateUseCase,
  GetEmailTemplateUseCase,
  ListEmailTemplatesUseCase,
  SendTestEmailTemplateUseCase,
  UpdateEmailTemplateUseCase,
} from "@modules/email-marketing/application/use-case/templates";

/** The account's e-mail templates. */
export class EmailTemplatesController {
  async list(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListEmailTemplatesUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async get(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetEmailTemplateUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data });
  }

  async create(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(CreateEmailTemplateUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId });
    return res.status(201).json({ ok: true, data });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(UpdateEmailTemplateUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, id });
    return res.status(200).json({ ok: true, data });
  }

  async delete(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container
      .resolve(DeleteEmailTemplateUseCase)
      .execute(req.auth.accountId, id);
    return res.status(204).send();
  }

  async sendTest(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(SendTestEmailTemplateUseCase).execute({
      accountId: req.auth.accountId,
      userId: req.auth.userId,
      templateId: id,
    });
    return res.status(200).json({ ok: true, data });
  }
}
