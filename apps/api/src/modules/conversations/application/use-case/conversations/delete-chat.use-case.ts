import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/**
 * "Apagar conversa", in Pingo only: the chat leaves the inbox, its search and
 * its counts, for good; its messages stay, and the person is told nothing.
 * What the person sends afterwards is dropped, and a conversation a user
 * starts with them is a new chat. Deleting it again changes nothing.
 */
@injectable()
export class DeleteChatUseCase {
  constructor(
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
  ) {}

  async execute(
    accountId: string,
    chatId: string,
    origin: ChangeOrigin,
    now = new Date(),
  ): Promise<void> {
    if (await this.conversations.deleteChat(accountId, chatId, now, origin))
      return;
    throw new NotFoundError(
      "Chat not found",
      undefined,
      ErrorCodes.CHAT_NOT_FOUND,
    );
  }
}
