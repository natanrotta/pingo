import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import {
  scheduledMessageNotEditable,
  scheduledMessageNotFound,
} from "@modules/conversations/application/service/scheduled-message-errors";
import type { IScheduledMessagesRepository } from "@modules/conversations/domain/repository/scheduled-messages-repository.interface";

/**
 * "Cancelar agendamento": a message that waits, or that failed, is given up
 * and leaves the chat's list. Its job finds it canceled and does nothing.
 * Canceling one already canceled changes nothing; one that was sent, or that
 * is being sent right now, cannot be canceled (409). A person cancels any of
 * the account; an agent, only what it scheduled.
 */
@injectable()
export class CancelScheduledMessageUseCase {
  constructor(
    @inject(DI_TOKENS.ScheduledMessagesRepository)
    private readonly scheduled: IScheduledMessagesRepository,
  ) {}

  async execute(
    accountId: string,
    id: string,
    origin: ChangeOrigin,
    now = new Date(),
  ): Promise<void> {
    const { actor } = origin;
    const found = await this.scheduled.findById(accountId, id);
    if (
      !found ||
      (actor?.type === "agent" && !found.isOfAgent(actor.agentId))
    ) {
      throw scheduledMessageNotFound();
    }
    if (await this.scheduled.cancel(accountId, id, now, origin)) return;
    const current = await this.scheduled.findById(accountId, id);
    if (current?.status === "CANCELED") return;
    throw scheduledMessageNotEditable();
  }
}
