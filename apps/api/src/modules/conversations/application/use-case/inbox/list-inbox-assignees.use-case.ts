import { inject, injectable } from "tsyringe";
import type { InboxAssigneesDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { toAssigneeDTO } from "@modules/conversations/domain/entity/chat.entity";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";

@injectable()
export class ListInboxAssigneesUseCase {
  constructor(
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
  ) {}

  async execute(
    accountId: string,
    userId: string,
    deviceIds?: string[],
  ): Promise<InboxAssigneesDTO> {
    const owners = await this.conversations.listInboxAssignees(
      accountId,
      deviceIds,
    );
    return {
      userId,
      assignees: owners.map(toAssigneeDTO).filter((owner) => owner !== null),
    };
  }
}
