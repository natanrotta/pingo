import { inject, injectable } from "tsyringe";
import type { AssigneeFilter, InboxPageDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ListChatPreviewsDTO } from "@modules/conversations/application/dto/conversation.dto";
import { accountDevices } from "@modules/conversations/application/service/account-devices";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import { decodeCursor, encodeCursor } from "@shared/util/page-cursor";
import type { IDevicesRepository } from "@modules/devices/domain/repository/devices-repository.interface";

/** The inbox: the chats of every device of the account (or of the ones asked
 *  for), on a tab, the most recent first, a page at a time. The dashboard
 *  reads it, and an agent does to find its chats (`assignee`). */
@injectable()
export class ListInboxUseCase {
  constructor(
    @inject(DI_TOKENS.DevicesRepository)
    private readonly devicesRepository: IDevicesRepository,
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
  ) {}

  async execute(
    accountId: string,
    {
      deviceIds,
      types,
      tab,
      search,
      from,
      to,
      chatIds,
      cursor,
      limit,
      assignee,
    }: ListChatPreviewsDTO & {
      /** Only the chats of the user, of one agent, or with nobody. */
      assignee?: AssigneeFilter | undefined;
    },
  ): Promise<InboxPageDTO> {
    const { chats, next } = await this.conversations.listInbox(accountId, {
      deviceIds: await accountDevices(
        this.devicesRepository,
        accountId,
        deviceIds,
      ),
      types,
      tab,
      search,
      from,
      to,
      chatIds,
      assignee,
      after: cursor === undefined ? undefined : decodeCursor(cursor),
      limit,
    });
    return {
      chats: chats.map((preview) => preview.toJSON()),
      nextCursor: next ? encodeCursor(next) : null,
      serverTime: new Date().toISOString(),
    };
  }
}
