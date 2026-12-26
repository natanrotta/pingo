import { randomUUID } from "node:crypto";
import { Request, Response } from "express";
import { container } from "tsyringe";
import type { AssigneeResponseDTO } from "@pingo/shared-types";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import type { SetChatAssigneeDTO } from "@modules/conversations/application/dto/conversation.dto";
import {
  DeleteMessageUseCase,
  type DeleteScope,
  ReactToMessageUseCase,
} from "@modules/conversations/application/use-case/channel-messages";
import type { ChannelSendResult } from "@modules/conversations/domain/provider/channel.interface";
import {
  AssignChatUseCase,
  DeleteChatUseCase,
  ListMessagesUseCase,
  MarkChatReadUseCase,
  StartChatUseCase,
} from "@modules/conversations/application/use-case/conversations";
import {
  GetInboxSummaryUseCase,
  ListInboxAssigneesUseCase,
  ListInboxUseCase,
  SearchInboxMessagesUseCase,
} from "@modules/conversations/application/use-case/inbox";

/** A retry of the dashboard sends the same key; without one, a new action. */
const idempotencyKeyOf = (req: Request): string =>
  req.header("idempotency-key")?.trim() || randomUUID();

const queued = (sent: ChannelSendResult) => ({
  messageId: sent.messageId,
  status: sent.status,
  chatId: sent.chatId ?? null,
  recipient: sent.recipient ?? null,
});

/** The inbox, for the dashboard. */
function inboxFilter(req: Request) {
  const allowed = req.auth.deviceIds;
  if (!allowed) return req.body;
  const requested: string[] | undefined = req.body.deviceIds;
  return {
    ...req.body,
    deviceIds: requested
      ? requested.filter((id) => allowed.includes(id))
      : allowed,
  };
}
export class ConversationController {
  async assignees(req: Request, res: Response): Promise<Response> {
    const { accountId, userId, deviceIds } = req.auth;
    const data = await container
      .resolve(ListInboxAssigneesUseCase)
      .execute(accountId, userId, deviceIds);
    return res.json({ ok: true, data });
  }

  async listChats(req: Request, res: Response): Promise<Response> {
    const useCase = container.resolve(ListInboxUseCase);
    const data = await useCase.execute(req.auth.accountId, inboxFilter(req));
    return res.status(200).json({ ok: true, data });
  }

  /** "Nova conversa": the chat of a number, found or created. */
  async startChat(req: Request, res: Response): Promise<Response> {
    const data = await container
      .resolve(StartChatUseCase)
      .execute(req.auth.accountId, req.body);
    return res.json({ ok: true, data });
  }

  /** "Apagar conversa": out of the inbox, in Pingo only. */
  async deleteChat(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const { accountId, userId } = req.auth;
    await container
      .resolve(DeleteChatUseCase)
      .execute(accountId, id, userOrigin(userId));
    return res.status(204).send();
  }

  /** Who answers the chat. `user` is always the person of the session. */
  async setAssignee(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const { accountId, userId } = req.auth;
    const asked = (req.body as SetChatAssigneeDTO).assignee;
    const assignee = await container.resolve(AssignChatUseCase).execute({
      accountId,
      chatId: id,
      assignee:
        asked === null
          ? null
          : asked.type === "user"
            ? { type: "user", userId }
            : { type: "agent", agentId: asked.agentId },
      origin: userOrigin(userId),
    });
    const data: AssigneeResponseDTO = { assignee };
    return res.status(200).json({ ok: true, data });
  }

  async summary(req: Request, res: Response): Promise<Response> {
    const useCase = container.resolve(GetInboxSummaryUseCase);
    const data = await useCase.execute(req.auth.accountId, req.auth.deviceIds);
    return res.status(200).json({ ok: true, data });
  }

  async searchMessages(req: Request, res: Response): Promise<Response> {
    const useCase = container.resolve(SearchInboxMessagesUseCase);
    const data = await useCase.execute(req.auth.accountId, inboxFilter(req));
    return res.status(200).json({ ok: true, data });
  }

  async listMessages(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const useCase = container.resolve(ListMessagesUseCase);
    const data = await useCase.execute(req.auth.accountId, id, req.body);
    return res.status(200).json({ ok: true, data });
  }

  async markRead(req: Request, res: Response): Promise<Response> {
    const { id } = req.params as { id: string };
    const useCase = container.resolve(MarkChatReadUseCase);
    const data = await useCase.execute(
      req.auth.accountId,
      id,
      req.body.chatJid,
    );
    return res.status(200).json({ ok: true, data });
  }

  /** A reaction of the person at the dashboard, queued like a send. */
  async react(req: Request, res: Response): Promise<Response> {
    const { id, messageId } = req.params as { id: string; messageId: string };
    const sent = await container.resolve(ReactToMessageUseCase).execute({
      accountId: req.auth.accountId,
      deviceId: id,
      messageId,
      emoji: (req.body as { emoji: string }).emoji,
      idempotencyKey: idempotencyKeyOf(req),
      source: "dashboard",
      allowedRecipients: [],
      recipientRule: "anyone",
    });
    return res.status(202).json({ ok: true, data: queued(sent) });
  }

  /** "For me" is done (204); "for everyone" is queued like a send (202). */
  async deleteMessage(req: Request, res: Response): Promise<Response> {
    const { id, messageId } = req.params as { id: string; messageId: string };
    const sent = await container.resolve(DeleteMessageUseCase).execute({
      accountId: req.auth.accountId,
      deviceId: id,
      messageId,
      scope: (req.query as { for: DeleteScope }).for,
      recipientRule: "anyone",
      source: "dashboard",
      idempotencyKey: idempotencyKeyOf(req),
    });
    if (!sent) return res.status(204).send();
    return res.status(202).json({ ok: true, data: queued(sent) });
  }
}
