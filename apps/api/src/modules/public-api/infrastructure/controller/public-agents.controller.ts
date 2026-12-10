import type { Request, Response } from "express";
import { container } from "tsyringe";
import { DescribeAgentsUseCase } from "@modules/ai-actions/application/use-case/agents";
import { requireAccess } from "../middleware/api-token-auth.middleware";

/** `/api/v1/agents`: the account's agents and the policy of each one. */
export class PublicAgentsController {
  async list(req: Request, res: Response): Promise<Response> {
    const { accountId } = requireAccess(req);
    const data = await container
      .resolve(DescribeAgentsUseCase)
      .execute(accountId);
    return res.status(200).json({ ok: true, data });
  }

  async get(req: Request, res: Response): Promise<Response> {
    const { accountId } = requireAccess(req);
    const { key } = req.params as { key: string };
    const data = await container
      .resolve(DescribeAgentsUseCase)
      .one(accountId, key);
    return res.status(200).json({ ok: true, data });
  }
}
