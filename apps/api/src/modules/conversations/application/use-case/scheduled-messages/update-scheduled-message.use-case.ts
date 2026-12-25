import { inject, injectable } from "tsyringe";
import {
  SCHEDULED_MESSAGE_LIMITS,
  type ScheduledMessageDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { UpdateScheduledMessageDTO } from "@modules/conversations/application/dto/scheduled-message.dto";
import {
  failureTextIn,
  scheduledMessageLimitReached,
  scheduledMessageNotEditable,
  scheduledMessageNotFound,
  scheduledMessageTimeInvalid,
} from "@modules/conversations/application/service/scheduled-message-errors";
import type { IScheduledMessageQueue } from "@modules/conversations/domain/provider/scheduled-message-queue.interface";
import type { IScheduledMessagesRepository } from "@modules/conversations/domain/repository/scheduled-messages-repository.interface";
import { scheduleRefusal } from "@shared/util/schedule-window";

export interface UpdateScheduledMessageInput {
  accountId: string;
  id: string;
  /** The agent that changes it; without one, a person of the account does. */
  agentId?: string | undefined;
  language: string;
}

/**
 * Edits the text or moves the time of a scheduled message, while it waits or
 * after it failed; it waits again afterwards. A new time is 5 minutes to 90
 * days ahead, and one that failed needs a new time (its own is past). The
 * text alone can change until the send takes the message.
 *
 * An agent changes only what it scheduled, and a person only what a person
 * did: a text goes out in the name of who wrote it.
 */
@injectable()
export class UpdateScheduledMessageUseCase {
  constructor(
    @inject(DI_TOKENS.ScheduledMessagesRepository)
    private readonly scheduled: IScheduledMessagesRepository,
    @inject(DI_TOKENS.ScheduledMessageQueue)
    private readonly queue: IScheduledMessageQueue,
  ) {}

  async execute(
    { accountId, id, agentId, language }: UpdateScheduledMessageInput,
    dto: UpdateScheduledMessageDTO,
    now = new Date(),
  ): Promise<ScheduledMessageDTO> {
    const current = await this.scheduled.findById(accountId, id);
    if (!current || (agentId && !current.isOfAgent(agentId))) {
      throw scheduledMessageNotFound();
    }
    if (!current.isOpen || (!agentId && current.author.type === "agent")) {
      throw scheduledMessageNotEditable();
    }

    const isMoved =
      dto.scheduledAt !== undefined &&
      dto.scheduledAt.getTime() !== current.scheduledAt.getTime();
    if (isMoved || current.status === "FAILED") {
      const refusal = scheduleRefusal(
        dto.scheduledAt ?? current.scheduledAt,
        now,
      );
      if (refusal) throw scheduledMessageTimeInvalid(refusal);
    }

    const saved = await this.scheduled.update(
      accountId,
      id,
      {
        body: dto.body,
        scheduledAt: dto.scheduledAt,
        cancelOnReply: dto.cancelOnReply,
      },
      SCHEDULED_MESSAGE_LIMITS.maxPerChat,
      now,
    );
    if (saved === "not_found") throw scheduledMessageNotFound();
    if (saved === "not_editable") throw scheduledMessageNotEditable();
    if (saved === "limit_reached") throw scheduledMessageLimitReached();
    // Asked for again even when the time did not move: harmless, and it puts
    // back a job that was lost.
    await this.queue.sendAt(accountId, saved.id, saved.scheduledAt);
    return saved.toJSON(failureTextIn(language));
  }
}
