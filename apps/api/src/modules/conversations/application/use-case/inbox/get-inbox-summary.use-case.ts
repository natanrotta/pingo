import { inject, injectable } from "tsyringe";
import type { InboxSummaryDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";

/** What the menu shows of the inbox: how many chats have news. */
@injectable()
export class GetInboxSummaryUseCase {
  constructor(
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
  ) {}

  async execute(
    accountId: string,
    deviceIds?: string[],
  ): Promise<InboxSummaryDTO> {
    return {
      unreadChats: await this.conversations.countUnreadChats(
        accountId,
        deviceIds,
      ),
      serverTime: new Date().toISOString(),
    };
  }
}
