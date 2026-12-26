import type {
  AssigneeTarget,
  ChangeOrigin,
} from "@modules/activity/domain/value-object/actor";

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
  /**
   * The rule of a deal is stricter: it is the agent's already, or it is
   * refused (`AGENT_NOT_ASSIGNEE`). One with nobody is taken on purpose
   * (`deals_claim`), never by writing in it.
   */
  requireDeal(
    accountId: string,
    dealId: string,
    agentId: string,
  ): Promise<void>;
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
  releaseAgent(
    accountId: string,
    agentId: string,
    origin: ChangeOrigin,
  ): Promise<void>;
  /** The chats and deals each agent is the assignee of. */
  countAttending(accountId: string): Promise<Map<string, number>>;
}
