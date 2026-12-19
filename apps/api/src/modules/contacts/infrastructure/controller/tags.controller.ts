import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  CreateTagUseCase,
  DeleteTagUseCase,
  ListTagPageUseCase,
  ListTagsUseCase,
  UpdateTagUseCase,
} from "@modules/contacts/application/use-case/tags";
import type { PickerPageQuery } from "@shared/dto/common.dto";

function projectTags<T extends { id: string; label: string; color: string }>(
  req: Request,
  tags: T[],
) {
  if (!req.auth.active || req.auth.active.features.includes("TAGS"))
    return tags;
  return tags.map(({ id, label, color }) => ({ id, label, color }));
}

/** The account's tags, to put on contacts. */
export class TagsController {
  async list(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListTagsUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data: projectTags(req, data) });
  }

  /** A page by label, for a picker. */
  async page(req: Request, res: Response): Promise<Response> {
    const data = await container.resolve(ListTagPageUseCase).execute({
      ...(req.query as unknown as PickerPageQuery),
      accountId: req.auth.accountId,
    });
    return res
      .status(200)
      .json({ ok: true, data: { ...data, tags: projectTags(req, data.tags) } });
  }

  async create(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(CreateTagUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId });
    return res.status(201).json({ ok: true, data });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(UpdateTagUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, id });
    return res.status(200).json({ ok: true, data });
  }

  async delete(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container.resolve(DeleteTagUseCase).execute(req.auth.accountId, id);
    return res.status(204).send();
  }
}
