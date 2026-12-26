import type { Request, Response } from "express";
import { container } from "tsyringe";
import type {
  AccountWebhookCreatedDTO,
  EventOperations,
  EventOperationsFilter,
  AccountWebhookDeliveryDTO,
  AccountWebhookDTO,
  AccountWebhookSavedDTO,
  ApiSuccessResponse,
  ResendAllDeliveriesDTO,
  TestWebhookResponseDTO,
} from "@pingo/shared-types";
import {
  CreateAccountWebhookUseCase,
  DeleteAccountWebhookUseCase,
  ListAccountWebhooksUseCase,
  ListEventOperationsUseCase,
  ListDeadAccountDeliveriesUseCase,
  ResendAccountDeliveriesUseCase,
  TestAccountWebhookUseCase,
  UpdateAccountWebhookUseCase,
} from "@modules/webhooks/application/use-case/account-webhooks";

const idOf = (req: Request): string => String(req.params["id"]);

/** The account's own webhooks, for its ADMINs. */
export class AccountWebhookController {
  async operations(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListEventOperationsUseCase)
      .execute(
        req.auth.accountId,
        req.query as unknown as EventOperationsFilter,
      );
    return res
      .status(200)
      .json({ ok: true, data } satisfies ApiSuccessResponse<EventOperations>);
  }
  async list(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListAccountWebhooksUseCase)
      .execute(req.auth.accountId);
    return res
      .status(200)
      .json({ ok: true, data } satisfies ApiSuccessResponse<
        AccountWebhookDTO[]
      >);
  }

  async create(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(CreateAccountWebhookUseCase)
      .execute(req.auth.accountId, req.body, req.auth.userId);
    return res.status(201).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<AccountWebhookCreatedDTO>);
  }

  async update(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(UpdateAccountWebhookUseCase)
      .execute(req.auth.accountId, idOf(req), req.body, req.auth.userId);
    return res.status(200).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<AccountWebhookSavedDTO>);
  }

  async delete(req: Request, res: Response): Promise<Response> {
    await container
      .resolve(DeleteAccountWebhookUseCase)
      .execute(req.auth.accountId, idOf(req), req.auth.userId);
    return res.status(204).send();
  }

  async test(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(TestAccountWebhookUseCase)
      .execute(req.auth.accountId, idOf(req), req.body, req.auth.userId);
    return res.status(200).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<TestWebhookResponseDTO>);
  }

  async listDead(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(ListDeadAccountDeliveriesUseCase)
      .execute(req.auth.accountId, idOf(req));
    return res
      .status(200)
      .json({ ok: true, data } satisfies ApiSuccessResponse<
        AccountWebhookDeliveryDTO[]
      >);
  }

  /** One, or every one. */
  async resend(req: Request, res: Response): Promise<Response> {
    const { deliveryId } = req.params as { deliveryId?: string };
    const data = await container
      .resolve(ResendAccountDeliveriesUseCase)
      .execute(req.auth.accountId, idOf(req), deliveryId);
    return res.status(202).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<ResendAllDeliveriesDTO>);
  }
}
