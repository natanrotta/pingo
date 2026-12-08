import { inject, injectable } from "tsyringe";
import type { AssigneeDTO, DeviceType } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { toAssigneeDTO } from "@modules/conversations/domain/entity/chat.entity";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";

export const CONTACT_CHATS_DEFAULT_LIMIT = 20;
export const CONTACT_CHATS_MAX_LIMIT = 50;

export interface ListContactChatsInput {
  accountId: string;
  contactId: string;
  limit?: number;
}

/** A chat of a contact: where it is and who answers it. */
export interface ContactChat {
  id: string;
  deviceId: string;
  type: DeviceType;
  lastMessageAt: string | null;
  assignee: AssigneeDTO | null;
}

/** The chats a person has in every device of the account, the one with the
 *  newest message first. A contact that is nobody's has none. */
@injectable()
export class ListContactChatsUseCase {
  constructor(
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
  ) {}

  async execute({
    accountId,
    contactId,
    limit = CONTACT_CHATS_DEFAULT_LIMIT,
  }: ListContactChatsInput): Promise<ContactChat[]> {
    const chats = await this.conversations.listChatsByContact(
      accountId,
      contactId,
      Math.min(Math.max(limit, 1), CONTACT_CHATS_MAX_LIMIT),
    );
    return chats.map((chat) => {
      const { type, lastMessageAt } = chat.toJSON();
      return {
        id: chat.id,
        deviceId: chat.deviceId,
        type,
        lastMessageAt,
        assignee: toAssigneeDTO(chat.assignee),
      };
    });
  }
}
