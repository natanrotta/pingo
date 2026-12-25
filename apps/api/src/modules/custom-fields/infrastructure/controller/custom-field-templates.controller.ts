import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { BulkTemplateUseCase } from "@modules/custom-fields/application/use-case/records/bulk-template.use-case";
import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  ArchiveCustomFieldTemplateUseCase,
  CreateCustomFieldTemplateUseCase,
  DeleteCustomFieldTemplateUseCase,
  GetCustomFieldTemplateUseCase,
  ListCustomFieldTemplatesUseCase,
  StartCustomFieldRolloutUseCase,
  UpdateCustomFieldTemplateUseCase,
} from "@modules/custom-fields/application/use-case/templates";

/** The account's templates of custom fields. */
export class CustomFieldTemplatesController {
  async bulk(
    req: Request,
    res: Response,
    kind: "contact" | "deal",
  ): Promise<Response> {
    const data = await container.resolve(BulkTemplateUseCase).execute({
      accountId: req.auth.accountId,
      templateId: req.params["id"] as string,
      kind,
      ids: req.body.ids,
      action: req.body.action,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(200).json({ ok: true, data });
  }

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

  async apply(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(StartCustomFieldRolloutUseCase)
      .execute(req.auth.accountId, id);
    return res.status(202).json({ ok: true, data });
  }

  async archive(req: Request, res: Response): Promise<Response> {
    return this.setArchived(req, res, true);
  }

  async unarchive(req: Request, res: Response): Promise<Response> {
    return this.setArchived(req, res, false);
  }

  private async setArchived(
    req: Request,
    res: Response,
    isArchived: boolean,
  ): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(ArchiveCustomFieldTemplateUseCase)
      .execute(req.auth.accountId, id, isArchived);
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
