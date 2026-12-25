import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  CreatePipelineWebhookUseCase,
  DeletePipelineWebhookUseCase,
  ListLeadAssigneesUseCase,
  ListPipelineWebhooksUseCase,
  SetPipelineWebhookActiveUseCase,
  SetPipelineWebhookAssigneeUseCase,
  TestPipelineWebhookUseCase,
  UpdatePipelineWebhookUseCase,
} from "@modules/pipeline/application/use-case/webhooks";

/** The inbound webhooks of a pipeline, as its owner manages them. */
export class PipelineWebhooksController {
  async list(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(ListPipelineWebhooksUseCase)
      .execute(req.auth.accountId, id);
    return res.status(200).json({ ok: true, data });
  }

  async create(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(CreatePipelineWebhookUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, pipelineId: id });
    return res.status(201).json({ ok: true, data });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(UpdatePipelineWebhookUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId, id });
    return res.status(200).json({ ok: true, data });
  }

  async setActive(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(SetPipelineWebhookActiveUseCase)
      .execute({
        accountId: req.auth.accountId,
        id,
        isActive: req.body.isActive,
      });
    return res.status(200).json({ ok: true, data });
  }

  async listAssignees(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListLeadAssigneesUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async setAssignee(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(SetPipelineWebhookAssigneeUseCase)
      .execute({
        accountId: req.auth.accountId,
        id,
        assignee: req.body.assignee,
      });
    return res.status(200).json({ ok: true, data });
  }

  async delete(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container
      .resolve(DeletePipelineWebhookUseCase)
      .execute(req.auth.accountId, id);
    return res.status(204).send();
  }

  async test(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(TestPipelineWebhookUseCase).execute({
      accountId: req.auth.accountId,
      id,
      payload: req.body.payload,
    });
    return res.status(200).json({ ok: true, data });
  }
}
