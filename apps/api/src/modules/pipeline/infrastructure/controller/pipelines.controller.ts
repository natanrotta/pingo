import { Request, Response } from "express";
import { container } from "tsyringe";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import {
  CreatePipelineUseCase,
  DeletePipelineUseCase,
  GetPipelineUseCase,
  SavePipelineStagesUseCase,
  SetPipelineStalledUseCase,
  UpdatePipelineUseCase,
} from "@modules/pipeline/application/use-case/pipelines";

/** The origins: one board each. */
export class PipelinesController {
  async get(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetPipelineUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data });
  }

  async create(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(CreatePipelineUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId });
    return res.status(201).json({ ok: true, data });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(UpdatePipelineUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, id });
    return res.status(200).json({ ok: true, data });
  }

  async saveStages(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(SavePipelineStagesUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      id,
      origin: userOrigin(req.auth.userId),
    });
    return res.status(200).json({ ok: true, data });
  }

  async setStalled(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(SetPipelineStalledUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, id });
    return res.status(200).json({ ok: true, data });
  }

  async delete(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container
      .resolve(DeletePipelineUseCase)
      .execute(req.auth.accountId, id, userOrigin(req.auth.userId));
    return res.status(204).send();
  }
}
