import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  FindEmailAbTakenUseCase,
  ListEmailAbTestsUseCase,
  RenameEmailAbTestUseCase,
  SplitEmailAbTestUseCase,
} from "@modules/email-marketing/application/use-case/ab-tests";

/** The account's A/B/C/D tests: the campaigns that share one. */
export class EmailAbTestsController {
  async list(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListEmailAbTestsUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async rename(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const { name } = req.body as { name: string };
    await container
      .resolve(RenameEmailAbTestUseCase)
      .execute(req.auth.accountId, id, name);
    return res.status(204).send();
  }

  async split(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(SplitEmailAbTestUseCase)
      .execute(req.auth.accountId, id, req.body.audience);
    return res.status(200).json({ ok: true, data });
  }

  async taken(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(FindEmailAbTakenUseCase)
      .execute(req.auth.accountId, id, req.body);
    return res.status(200).json({ ok: true, data });
  }
}
