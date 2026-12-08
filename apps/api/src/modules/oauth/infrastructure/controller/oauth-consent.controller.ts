import { Request, Response } from "express";
import { container } from "tsyringe";
import {
  DecideConsentUseCase,
  PreviewConsentUseCase,
} from "@modules/oauth/application/use-case/authorization";
import {
  ListGrantsUseCase,
  RevokeGrantUseCase,
} from "@modules/oauth/application/use-case/grant";

/** What the signed-in user does about OAuth: consent to a connection, and
 *  see and revoke the ones given. */
export class OAuthConsentController {
  async preview(req: Request, res: Response): Promise<Response> {
    const data = await container.resolve(PreviewConsentUseCase).execute({
      accountId: req.auth.accountId,
      params: req.body.params,
    });
    return res.status(200).json({ ok: true, data });
  }

  async decide(req: Request, res: Response): Promise<Response> {
    const data = await container.resolve(DecideConsentUseCase).execute({
      ...req.body,
      accountId: req.auth.accountId,
      userId: req.auth.userId,
    });
    return res.status(200).json({ ok: true, data });
  }

  async listGrants(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListGrantsUseCase)
      .execute(req.auth.accountId);
    return res.status(200).json({ ok: true, data });
  }

  async revokeGrant(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container.resolve(RevokeGrantUseCase).execute({
      accountId: req.auth.accountId,
      userId: req.auth.userId,
      grantId: id,
    });
    return res.status(204).send();
  }
}
