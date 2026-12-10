import { inject, injectable } from "tsyringe";
import type { AgentStatsDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type { IAiActionsRepository } from "@modules/ai-actions/domain/repository/ai-actions-repository.interface";

/** The numbers of the Agentes table: what each agent did, what waits for the
 *  user, and how many chats and deals it has. */
@injectable()
export class AgentStatsService {
  constructor(
    @inject(DI_TOKENS.AiActionsRepository)
    private readonly actions: IAiActionsRepository,
    @inject(DI_TOKENS.AgentWorkGateway)
    private readonly work: IAgentWorkGateway,
  ) {}

  /** Read once for the account; the answer gives each agent's numbers. */
  async forAccount(
    accountId: string,
  ): Promise<(agentId: string) => AgentStatsDTO> {
    const [byAgent, attending] = await Promise.all([
      this.actions.statsByAgent(accountId),
      this.work.countAttending(accountId),
    ]);
    return (agentId) => ({
      actions: byAgent.get(agentId)?.actions ?? 0,
      pending: byAgent.get(agentId)?.pending ?? 0,
      attending: attending.get(agentId) ?? 0,
    });
  }
}
