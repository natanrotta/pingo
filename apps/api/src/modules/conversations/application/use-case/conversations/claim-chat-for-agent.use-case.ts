import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import { ForbiddenError, NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

export interface ClaimChatForAgentInput {
  accountId: string;
  chatId: string;
  agentId: string;
}

/**
 * What an agent must pass before it writes in a chat: a chat with nobody
 * becomes its own, its own stays so, and one that is with the user or with
 * another agent refuses it. The agent is the caller's to resolve.
 */
@injectable()
export class ClaimChatForAgentUseCase {
  constructor(
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
  ) {}

  async execute({
    accountId,
    chatId,
    agentId,
  }: ClaimChatForAgentInput): Promise<{ claimed: boolean }> {
    const claim = await this.conversations.claimChatForAgent(
      accountId,
      chatId,
      agentId,
    );
    switch (claim) {
      case "claimed":
        return { claimed: true };
      case "own":
        return { claimed: false };
      case "chat_not_found":
        throw new NotFoundError(
          "Chat not found",
          undefined,
          ErrorCodes.CHAT_NOT_FOUND,
        );
      case "taken":
        throw new ForbiddenError(
          "The chat is with somebody else",
          undefined,
          ErrorCodes.AGENT_NOT_ASSIGNEE,
        );
    }
  }
}
