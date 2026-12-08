import type { DealEventPayloads } from "@pingo/shared-types";
import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/ai-actions/domain/value-object/actor";

type ActionDealEventType =
  "action_required" | "action_resolved" | "action_failed";

export type ActionDealEvent = {
  [Type in ActionDealEventType]: {
    type: Type;
    payload: DealEventPayloads[Type];
    origin: ChangeOrigin;
    aiActionId: string;
  };
}[ActionDealEventType];

/**
 * The chats and the deals, as Ações da IA needs them. Their modules depend on
 * this one (an assignee may be an agent), so this one reaches them only
 * through this port, implemented where both are known (`public-api`).
 */
export interface IAgentWorkGateway {
  /**
   * The agent's rule to write: a chat with nobody becomes the agent's, its
   * own is fine, and one with the user or another agent is refused
   * (`AGENT_NOT_ASSIGNEE`).
   */
  claimChat(accountId: string, chatId: string, agentId: string): Promise<void>;
  claimDeal(accountId: string, dealId: string, agentId: string): Promise<void>;
  assignChat(
    accountId: string,
    chatId: string,
    assignee: AssigneeTarget,
    origin: ChangeOrigin,
  ): Promise<void>;
  assignDeal(
    accountId: string,
    dealId: string,
    assignee: AssigneeTarget,
    origin: ChangeOrigin,
  ): Promise<void>;
  /** Every chat and deal of a deleted agent is left with nobody. */
  releaseAgent(accountId: string, agentId: string): Promise<void>;
  /** The chats and deals each agent is the assignee of. */
  countAttending(accountId: string): Promise<Map<string, number>>;
  /** A line in the deal's history; best effort, never throws. */
  recordDealEvent(
    accountId: string,
    dealId: string,
    event: ActionDealEvent,
  ): Promise<void>;
}
