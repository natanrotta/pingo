import { container, inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  ActionDealEvent,
  IAgentWorkGateway,
} from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/ai-actions/domain/value-object/actor";
import {
  AssignChatUseCase,
  ClaimChatForAgentUseCase,
} from "@modules/conversations/application/use-case/conversations";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import type { CrmEventRecorder } from "@modules/pipeline/application/service/crm-event-recorder";
import {
  AssignDealUseCase,
  ClaimDealForAgentUseCase,
} from "@modules/pipeline/application/use-case/deals";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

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
    @inject(DI_TOKENS.CrmEventRecorder)
    private readonly history: CrmEventRecorder,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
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

  async claimDeal(
    accountId: string,
    dealId: string,
    agentId: string,
  ): Promise<void> {
    await container
      .resolve(ClaimDealForAgentUseCase)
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

  async releaseAgent(accountId: string, agentId: string): Promise<void> {
    await Promise.all([
      this.conversations.reassignAgentChats(accountId, agentId, null),
      this.deals.reassignAgentDeals(accountId, agentId, null),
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

  async recordDealEvent(
    accountId: string,
    dealId: string,
    event: ActionDealEvent,
  ): Promise<void> {
    try {
      const deal = await this.deals.findById(accountId, dealId);
      if (!deal) return;
      await this.history.record({
        accountId,
        dealId,
        contactId: deal.contactId,
        ...event,
      });
    } catch (error) {
      this.logger.warn(
        {
          accountId,
          dealId,
          error: error instanceof Error ? error.message : String(error),
        },
        "ai action: could not write the deal's history",
      );
    }
  }
}
