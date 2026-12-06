import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  CreateDealUseCase,
  DeleteDealUseCase,
  FindPipelineContactsUseCase,
  GetDealUseCase,
  GetPipelineBoardUseCase,
  ImportDealsUseCase,
  ListDealsUseCase,
  ListLostReasonsUseCase,
  MoveDealUseCase,
  SetDealTagsUseCase,
  UpdateDealStatusUseCase,
} from "@modules/pipeline/application/use-case/deals";

/** The deals of a board: its counts, its columns, and each deal. */
export class DealsController {
  async board(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetPipelineBoardUseCase)
      .execute({ accountId: req.auth.accountId, id, filter: req.body });
    return res.status(200).json({ ok: true, data });
  }

  async list(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(ListDealsUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, pipelineId: id });
    return res.status(200).json({ ok: true, data });
  }

  async create(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(CreateDealUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, pipelineId: id });
    return res.status(201).json({ ok: true, data });
  }

  async import(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(ImportDealsUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, pipelineId: id });
    return res.status(200).json({ ok: true, data });
  }

  async contacts(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(FindPipelineContactsUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, pipelineId: id });
    return res.status(200).json({ ok: true, data });
  }

  async get(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetDealUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data });
  }

  async updateStatus(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(UpdateDealStatusUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, id });
    return res.status(200).json({ ok: true, data });
  }

  async move(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(MoveDealUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, id });
    return res.status(200).json({ ok: true, data });
  }

  async setTags(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(SetDealTagsUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, id });
    return res.status(200).json({ ok: true, data });
  }

  async delete(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container.resolve(DeleteDealUseCase).execute(req.auth.accountId, id);
    return res.status(204).send();
  }

  async lostReasons(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListLostReasonsUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }
}
