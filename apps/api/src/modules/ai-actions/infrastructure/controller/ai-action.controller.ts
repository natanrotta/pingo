import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  AssumeHandoffUseCase,
  DecideAiActionUseCase,
  GetAiActionUseCase,
  GetAiSummaryUseCase,
  ListAiActionsUseCase,
} from "@modules/ai-actions/application/use-case/actions";

/** What the agents did and what waits for the user (Pendentes, Histórico). */
export class AiActionController {
  async list(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListAiActionsUseCase)
      .execute({ ...req.body, accountId: req.auth.accountId });
    return res.status(200).json({ ok: true, data });
  }

  async get(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(GetAiActionUseCase)
      .execute({ accountId: req.auth.accountId, actionId: id });
    return res.status(200).json({ ok: true, data });
  }

  async assume(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(AssumeHandoffUseCase).execute({
      accountId: req.auth.accountId,
      userId: req.auth.userId,
      actionId: id,
    });
    return res.status(200).json({ ok: true, data });
  }

  async approve(req: Request, res: Response): Promise<Response> {
    return this.decide(req, res, "approved");
  }

  async refuse(req: Request, res: Response): Promise<Response> {
    return this.decide(req, res, "refused");
  }

  private async decide(
    req: Request,
    res: Response,
    decision: "approved" | "refused",
  ): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container.resolve(DecideAiActionUseCase).execute({
      accountId: req.auth.accountId,
      userId: req.auth.userId,
      actionId: id,
      decision,
    });
    return res.status(200).json({ ok: true, data });
  }

  async summary(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(GetAiSummaryUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }
}
