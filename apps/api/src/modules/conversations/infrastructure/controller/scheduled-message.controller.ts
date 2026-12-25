import { Request, Response } from "express";
import { container } from "tsyringe";
import type {
  ApiSuccessResponse,
  ScheduledMessageDTO,
  ScheduledMessagesResponseDTO,
} from "@pingo/shared-types";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import {
  CancelScheduledMessageUseCase,
  CreateScheduledMessageUseCase,
  ListScheduledMessagesUseCase,
  UpdateScheduledMessageUseCase,
} from "@modules/conversations/application/use-case/scheduled-messages";

/** The language the failure of a message is worded in: the request's. */
const languageOf = (req: Request): string => req.locale || req.auth.language;

/** The messages a person schedules for a chat, for the dashboard. */
export class ScheduledMessageController {
  async create(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const { accountId, userId } = req.auth;
    const data = await container.resolve(CreateScheduledMessageUseCase).execute(
      {
        accountId,
        author: { type: "user", userId },
        chatId: id,
        language: languageOf(req),
      },
      req.body,
    );
    return res.status(201).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<ScheduledMessageDTO>);
  }

  async list(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(ListScheduledMessagesUseCase)
      .execute(req.auth.accountId, id, languageOf(req));
    return res.status(200).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<ScheduledMessagesResponseDTO>);
  }

  async update(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const data = await container
      .resolve(UpdateScheduledMessageUseCase)
      .execute(
        { accountId: req.auth.accountId, id, language: languageOf(req) },
        req.body,
      );
    return res.status(200).json({
      ok: true,
      data,
    } satisfies ApiSuccessResponse<ScheduledMessageDTO>);
  }

  async cancel(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    await container
      .resolve(CancelScheduledMessageUseCase)
      .execute(req.auth.accountId, id, userOrigin(req.auth.userId));
    return res.status(204).send();
  }
}
