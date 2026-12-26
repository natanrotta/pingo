import { container, inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import {
  type AssigneeTarget,
  type ChangeOrigin,
  inBatch,
} from "@modules/activity/domain/value-object/actor";
import {
  AssignChatUseCase,
  ClaimChatForAgentUseCase,
} from "@modules/conversations/application/use-case/conversations";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import {
  AssignDealUseCase,
  RequireDealOfAgentUseCase,
} from "@modules/pipeline/application/use-case/deals";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";

/**
 * The chats and the deals, for Ações da IA. The use cases are resolved at
 * each call: they depend on Ações da IA themselves (a handoff closes when the
 * user takes the work), so injecting them here would close a cycle.
 */
@injectable()
export class AgentWorkGateway implements IAgentWorkGateway {
  constructor(
    @inject(DI_TOKENS.ConversationsRepository)
    private readonly conversations: IConversationsRepository,
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async claimChat(
    accountId: string,
    chatId: string,
    agentId: string,
  ): Promise<void> {
    await container
      .resolve(ClaimChatForAgentUseCase)
      .execute({ accountId, chatId, agentId });
  }

  async requireDeal(
    accountId: string,
    dealId: string,
    agentId: string,
  ): Promise<void> {
    await container
      .resolve(RequireDealOfAgentUseCase)
      .execute({ accountId, dealId, agentId });
  }

  async assignChat(
    accountId: string,
    chatId: string,
    assignee: AssigneeTarget,
    origin: ChangeOrigin,
  ): Promise<void> {
    await container
      .resolve(AssignChatUseCase)
      .execute({ accountId, chatId, assignee, origin });
  }

  async assignDeal(
    accountId: string,
    dealId: string,
    assignee: AssigneeTarget,
    origin: ChangeOrigin,
  ): Promise<void> {
    await container
      .resolve(AssignDealUseCase)
      .execute({ accountId, dealId, assignee, origin });
  }

  async releaseAgent(
    accountId: string,
    agentId: string,
    origin: ChangeOrigin,
  ): Promise<void> {
    const batch = inBatch(origin);
    await Promise.all([
      this.conversations.releaseAgentChats(accountId, agentId, batch),
      this.deals.releaseAgentDeals(accountId, agentId, batch),
    ]);
  }

  async countAttending(accountId: string): Promise<Map<string, number>> {
    const [chats, deals] = await Promise.all([
      this.conversations.countChatsByAgent(accountId),
      this.deals.countDealsByAgent(accountId),
    ]);
    const total = new Map(chats);
    for (const [agentId, count] of deals) {
      total.set(agentId, (total.get(agentId) ?? 0) + count);
    }
    return total;
  }
}
