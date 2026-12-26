import type { MessageSource } from "@pingo/shared-types";
import type { CloseHandoffsUseCase } from "@modules/ai-actions/application/use-case/actions";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import type { ChannelSendResult } from "@modules/conversations/domain/provider/channel.interface";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";

/**
 * A person who sends a message from the dashboard takes its chat (D14b),
 * whoever it was with. Never for a send of the API or the MCP: an agent takes
 * a chat by its own rule (`ClaimChatForAgentUseCase`). The message is already
 * queued by now; a replay of the same request takes the chat again. A handoff
 * that waited for that chat is answered: the person took it.
 */
export async function takeChatOnDashboardSend(
  conversations: IConversationsRepository,
  handoffs: CloseHandoffsUseCase,
  by: {
    accountId: string;
    source: MessageSource;
    userId?: string | undefined;
  },
  sent: ChannelSendResult,
): Promise<void> {
  if (by.source !== "dashboard" || !by.userId || !sent.chatId) return;
  await conversations.setAssignee(
    by.accountId,
    sent.chatId,
    { type: "user", userId: by.userId },
    userOrigin(by.userId),
  );
  await handoffs.execute({
    accountId: by.accountId,
    target: { chatId: sent.chatId },
    userId: by.userId,
  });
}
