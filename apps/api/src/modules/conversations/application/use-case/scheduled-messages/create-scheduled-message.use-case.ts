import { inject, injectable } from "tsyringe";
import {
  SCHEDULED_MESSAGE_LIMITS,
  type ScheduledMessageDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { AssigneeTarget } from "@modules/activity/domain/value-object/actor";
import type { CreateScheduledMessageDTO } from "@modules/conversations/application/dto/scheduled-message.dto";
import {
  failureTextIn,
  scheduledMessageLimitReached,
  scheduledMessageTimeInvalid,
} from "@modules/conversations/application/service/scheduled-message-errors";
import type { IScheduledMessageQueue } from "@modules/conversations/domain/provider/scheduled-message-queue.interface";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import type { IScheduledMessagesRepository } from "@modules/conversations/domain/repository/scheduled-messages-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { scheduleRefusal } from "@shared/util/schedule-window";

export interface CreateScheduledMessageInput {
  accountId: string;
  /** Who schedules it: the message is sent as this one. */
  author: NonNullable<AssigneeTarget>;
  /** The agent's action it is part of. */
  aiActionId?: string | undefined;
  chatId: string;
  language: string;
}

/**
 * "Agendar mensagem": a text for a chat of the account, 5 minutes to 90 days
 * ahead. Nothing about the send is checked now (the device, the 24 h window):
 * what holds at its time decides, as for a send by hand then.
 */
@injectable()
export class CreateScheduledMessageUseCase {
  constructor(
    @inject(DI_TOKENS.ScheduledMessagesRepository)
    private readonly scheduled: IScheduledMessagesRepository,
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
    @inject(DI_TOKENS.ScheduledMessageQueue)
    private readonly queue: IScheduledMessageQueue,
  ) {}

  async execute(
    {
      accountId,
      author,
      aiActionId,
      chatId,
      language,
    }: CreateScheduledMessageInput,
    dto: CreateScheduledMessageDTO,
    now = new Date(),
  ): Promise<ScheduledMessageDTO> {
    const [preview] = await this.conversations.findChatPreviews(accountId, [
      chatId,
    ]);
    if (!preview) {
      throw new NotFoundError(
        "Chat not found",
        undefined,
        ErrorCodes.CHAT_NOT_FOUND,
      );
    }
    const refusal = scheduleRefusal(dto.scheduledAt, now);
    if (refusal) throw scheduledMessageTimeInvalid(refusal);

    const saved = await this.scheduled.create(
      {
        accountId,
        chatId,
        deviceId: preview.deviceId,
        author,
        aiActionId,
        body: dto.body,
        scheduledAt: dto.scheduledAt,
        cancelOnReply: dto.cancelOnReply,
      },
      SCHEDULED_MESSAGE_LIMITS.maxPerChat,
    );
    if (!saved) throw scheduledMessageLimitReached();
    try {
      await this.queue.sendAt(accountId, saved.id, saved.scheduledAt);
    } catch (error) {
      // Without its job it would wait on screen and never go: it is taken
      // back, and the user schedules again.
      await this.scheduled.cancel(accountId, saved.id, now, null);
      throw error;
    }
    return saved.toJSON(failureTextIn(language));
  }
}
