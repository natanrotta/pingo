import type {
  ActionDealEvent,
  IAgentWorkGateway,
} from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/ai-actions/domain/value-object/actor";
import { ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";

/** Chats and deals for specs: who has each one, and what was written about it. */
export class FakeAgentWorkGateway implements IAgentWorkGateway {
  readonly chats = new Map<string, AssigneeTarget>();
  readonly deals = new Map<string, AssigneeTarget>();
  readonly dealEvents: { dealId: string; event: ActionDealEvent }[] = [];
  readonly released: string[] = [];
  readonly assignments: { id: string; origin: ChangeOrigin }[] = [];

  private claim(map: Map<string, AssigneeTarget>, id: string, agentId: string) {
    const current = map.get(id) ?? null;
    if (current === null) {
      map.set(id, { type: "agent", agentId });
      return;
    }
    if (current.type === "agent" && current.agentId === agentId) return;
    throw new ForbiddenError(
      "It is with someone else",
      undefined,
      ErrorCodes.AGENT_NOT_ASSIGNEE,
    );
  }

  async claimChat(_accountId: string, chatId: string, agentId: string) {
    this.claim(this.chats, chatId, agentId);
  }

  async claimDeal(_accountId: string, dealId: string, agentId: string) {
    this.claim(this.deals, dealId, agentId);
  }

  async assignChat(
    _accountId: string,
    chatId: string,
    assignee: AssigneeTarget,
    origin: ChangeOrigin,
  ) {
    this.chats.set(chatId, assignee);
    this.assignments.push({ id: chatId, origin });
  }

  async assignDeal(
    _accountId: string,
    dealId: string,
    assignee: AssigneeTarget,
    origin: ChangeOrigin,
  ) {
    this.deals.set(dealId, assignee);
    this.assignments.push({ id: dealId, origin });
  }

  async releaseAgent(_accountId: string, agentId: string) {
    this.released.push(agentId);
  }

  async countAttending(): Promise<Map<string, number>> {
    const counts = new Map<string, number>();
    for (const assignee of [...this.chats.values(), ...this.deals.values()]) {
      if (assignee?.type !== "agent") continue;
      counts.set(assignee.agentId, (counts.get(assignee.agentId) ?? 0) + 1);
    }
    return counts;
  }

  async recordDealEvent(
    _accountId: string,
    dealId: string,
    event: ActionDealEvent,
  ) {
    this.dealEvents.push({ dealId, event });
  }
}
