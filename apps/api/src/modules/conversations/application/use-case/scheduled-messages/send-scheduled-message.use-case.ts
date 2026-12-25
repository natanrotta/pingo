import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import { SendChannelMessageUseCase } from "@modules/conversations/application/use-case/channel-messages/send-channel-message.use-case";
import type { ScheduledMessage } from "@modules/conversations/domain/entity/scheduled-message.entity";
import type { ChatPreview } from "@modules/conversations/domain/entity/chat-preview.entity";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import type {
  IScheduledMessagesRepository,
  ScheduledMessageOutcome,
} from "@modules/conversations/domain/repository/scheduled-messages-repository.interface";
import { AppError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/**
 * The `scheduled-message-send` job, at the message's time. A message still
 * SCHEDULED for exactly that time is claimed (so two jobs, or a retry, never
 * send it twice) and sent through the dashboard's own send, as the person who
 * scheduled it: the device, the 24 h window and every other rule of a send by
 * hand decide, and the person takes the chat. One an agent scheduled is sent
 * as the agent's, and only while it still could: the agent is on, its policy
 * allows it and the chat is its own. It ends SENT with its message,
 * FAILED with the code of what refused it (nothing sends it again by itself),
 * or CANCELED when its chat was deleted meanwhile. One moved to another time,
 * canceled or already sent is left alone.
 *
 * Returns when the job must run again: another job holds the message, and
 * this one looks again once that lease ends. `null`: nothing left to do.
 *
 * The account is the one the row was saved under by a request of that
 * account; the id comes from the job, never from a caller.
 */
@injectable()
export class SendScheduledMessageUseCase {
  constructor(
    @inject(DI_TOKENS.ScheduledMessagesRepository)
    private readonly scheduled: IScheduledMessagesRepository,
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(SendChannelMessageUseCase)
    private readonly send: SendChannelMessageUseCase,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(
    id: string,
    scheduledAt: Date,
    now = new Date(),
  ): Promise<Date | null> {
    const claim = await this.scheduled.claimDueInternal(id, scheduledAt, now);
    if (!claim) return null;
    if ("busyUntil" in claim) return claim.busyUntil;

    if ("refused" in claim) {
      this.logger.info(
        { scheduledMessageId: id, outcome: "FAILED", errorCode: claim.refused },
        "scheduled message settled",
      );
      return null;
    }

    const { message } = claim;
    const outcome = await this.outcomeOf(message);
    await this.scheduled.settleInternal(message.id, outcome);
    this.logger.info(
      {
        accountId: message.accountId,
        scheduledMessageId: message.id,
        outcome: outcome.status,
        ...(outcome.status === "FAILED" && { errorCode: outcome.error }),
      },
      "scheduled message settled",
    );
    return null;
  }

  private async outcomeOf(
    message: ScheduledMessage,
  ): Promise<ScheduledMessageOutcome> {
    const { accountId, chatId } = message;
    const [chat] = await this.conversations.findChatPreviews(accountId, [
      chatId,
    ]);
    // Deleted, alone or with its contact: nobody is there to write to.
    if (!chat) return { status: "CANCELED" };
    const { author } = message;
    const refusal =
      author.type === "agent"
        ? await this.agentRefusal(accountId, author.id, chat)
        : null;
    if (refusal) return { status: "FAILED", error: refusal };
    try {
      const sent = await this.send.execute({
        accountId,
        deviceId: message.deviceId,
        to: { chatId },
        message: { type: "text", text: message.body },
        // A job that runs again for the same time repeats the same send.
        idempotencyKey: `scheduled:${message.id}:${message.scheduledAt.getTime()}`,
        allowedRecipients: [],
        recipientRule: "anyone",
        allowMediaUrls: false,
        ...(author.type === "agent"
          ? { source: "mcp", sentByAgentId: author.id }
          : { source: "dashboard", userId: author.id }),
      });
      return { status: "SENT", messageId: sent.messageId };
    } catch (error) {
      if (!(error instanceof AppError)) {
        // Its message can quote what was sent: only the kind is kept.
        this.logger.error(
          {
            accountId,
            scheduledMessageId: message.id,
            error: error instanceof Error ? error.name : "unknown",
          },
          "scheduled message: the send failed unexpectedly",
        );
        return {
          status: "FAILED",
          error: ErrorCodes.SCHEDULED_MESSAGE_SEND_FAILED,
        };
      }
      // Deleted between the look above and the send.
      if (error.code === ErrorCodes.CHAT_NOT_FOUND) {
        return { status: "CANCELED" };
      }
      return { status: "FAILED", error: error.code };
    }
  }

  /** Why the agent may no longer write there; null when it may. */
  private async agentRefusal(
    accountId: string,
    agentId: string,
    chat: ChatPreview,
  ): Promise<string | null> {
    const agent = await this.agents.findById(accountId, agentId);
    if (!agent) return ErrorCodes.AGENT_NOT_FOUND;
    if (!agent.active) return ErrorCodes.AGENT_INACTIVE;
    if (!agent.maySchedule(chat.toJSON().isGroup)) {
      return ErrorCodes.AGENT_ACTION_BLOCKED;
    }
    const { assignee } = chat;
    return assignee?.type === "agent" && assignee.id === agentId
      ? null
      : ErrorCodes.AGENT_NOT_ASSIGNEE;
  }
}
