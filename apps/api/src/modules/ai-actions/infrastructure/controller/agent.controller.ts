import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  CreateAgentUseCase,
  DeleteAgentUseCase,
  ListAgentsUseCase,
  UpdateAgentUseCase,
} from "@modules/ai-actions/application/use-case/agents";
import {
  ListAgentWorksUseCase,
  ReadAgentWorkUseCase,
  ResendAgentWorkUseCase,
} from "@modules/ai-actions/application/use-case/works";
import {
  type ListAgentWorksDTO,
  WorkAttemptsQuery,
  WorkEventsQuery,
} from "@modules/ai-actions/application/dto/agent-work.dto";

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

  async works(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(ListAgentWorksUseCase).execute({
      ...(req.query as unknown as ListAgentWorksDTO),
      accountId: req.auth.accountId,
      agentId: id,
    });
    return res.status(200).json({ ok: true, data });
  }

  async events(req: Request, res: Response): Promise<Response> {
    const { id, workId } = req.params as { id: string; workId: string };
    const modules = req.auth.active?.features;
    const data = await container.resolve(ReadAgentWorkUseCase).events({
      ...WorkEventsQuery.parse(req.query),
      accountId: req.auth.accountId,
      agentId: id,
      workId,
      ...(modules && { modules }),
    });
    return res.status(200).json({ ok: true, data });
  }

  async executions(req: Request, res: Response): Promise<Response> {
    const { id, workId } = req.params as { id: string; workId: string };
    const data = await container.resolve(ReadAgentWorkUseCase).executions({
      ...WorkAttemptsQuery.parse(req.query),
      accountId: req.auth.accountId,
      agentId: id,
      workId,
    });
    return res.status(200).json({ ok: true, data });
  }

  async attempts(req: Request, res: Response): Promise<Response> {
    const { id, workId } = req.params as { id: string; workId: string };
    const data = await container.resolve(ReadAgentWorkUseCase).attempts({
      ...WorkAttemptsQuery.parse(req.query),
      accountId: req.auth.accountId,
      agentId: id,
      workId,
    });
    return res.status(200).json({ ok: true, data });
  }

  async resendWork(req: Request, res: Response): Promise<Response> {
    const { id, workId } = req.params as { id: string; workId: string };
    const data = await container.resolve(ResendAgentWorkUseCase).execute({
      accountId: req.auth.accountId,
      userId: req.auth.userId,
      agentId: id,
      workId,
    });
    return res.status(200).json({ ok: true, data });
  }
}
