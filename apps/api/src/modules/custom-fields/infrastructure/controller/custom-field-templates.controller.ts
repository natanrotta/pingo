import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  CreateCustomFieldTemplateUseCase,
  DeleteCustomFieldTemplateUseCase,
  GetCustomFieldTemplateUseCase,
  ListCustomFieldTemplatesUseCase,
  UpdateCustomFieldTemplateUseCase,
} from "@modules/custom-fields/application/use-case/templates";

/** The account's templates of custom fields. */
export class CustomFieldTemplatesController {
  async list(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListCustomFieldTemplatesUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async get(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetCustomFieldTemplateUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data });
  }

  async create(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(CreateCustomFieldTemplateUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId });
    return res.status(201).json({ ok: true, data });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(UpdateCustomFieldTemplateUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, id });
    return res.status(200).json({ ok: true, data });
  }

  async delete(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container
      .resolve(DeleteCustomFieldTemplateUseCase)
      .execute(req.auth.accountId, id);
    return res.status(204).send();
  }
}
