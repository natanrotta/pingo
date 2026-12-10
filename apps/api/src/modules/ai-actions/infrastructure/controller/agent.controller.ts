import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  CreateAgentUseCase,
  DeleteAgentUseCase,
  ListAgentsUseCase,
  UpdateAgentUseCase,
} from "@modules/ai-actions/application/use-case/agents";

/** The agents of the account (Ações da IA › Agentes). */
export class AgentController {
  async list(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListAgentsUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async create(req: Request, res: Response): Promise<Response> {
    const data = await container.resolve(CreateAgentUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      userId: req.auth.userId,
    });
    return res.status(201).json({ ok: true, data });
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(UpdateAgentUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      userId: req.auth.userId,
      agentId: id,
    });
    return res.status(200).json({ ok: true, data });
  }

  async remove(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container.resolve(DeleteAgentUseCase).execute({
      accountId: req.auth.accountId,
      userId: req.auth.userId,
      agentId: id,
    });
    return res.status(204).send();
  }
}
