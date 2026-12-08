import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { CloseHandoffsUseCase } from "@modules/ai-actions/application/use-case/actions";
import { takeChatOnDashboardSend } from "@modules/conversations/application/service/take-chat";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";

/**
 * `takeChatOnDashboardSend`, for the sends of the dashboard that do not go
 * through `SendChannelMessageUseCase` (a channel's own route).
 */
@injectable()
export class ChatTaker {
  constructor(
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
    @inject(CloseHandoffsUseCase)
    private readonly handoffs: CloseHandoffsUseCase,
  ) {}

  /** The person who sent takes the chat the message went to. */
  async byUser(
    accountId: string,
    userId: string,
    chatId: string | null | undefined,
  ): Promise<void> {
    if (!chatId) return;
    await takeChatOnDashboardSend(
      this.conversations,
      this.handoffs,
      { accountId, source: "dashboard", userId },
      { messageId: "", status: "PENDING", chatId },
    );
  }
}
