import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  CreatePipelineGroupUseCase,
  DeletePipelineGroupUseCase,
  ListPipelineGroupsUseCase,
  UpdatePipelineGroupUseCase,
} from "@modules/pipeline/application/use-case/groups";

/** The groups of origins, as the selector shows them. */
export class PipelineGroupsController {
  async list(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListPipelineGroupsUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async create(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(CreatePipelineGroupUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId });
    return res.status(201).json({ ok: true, data });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(UpdatePipelineGroupUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, id });
    return res.status(200).json({ ok: true, data });
  }

  async delete(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container
      .resolve(DeletePipelineGroupUseCase)
      .execute(req.auth.accountId, id);
    return res.status(204).send();
  }
}
