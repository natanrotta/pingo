import { inject, injectable } from "tsyringe";
import type { AgentDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { AgentStatsService } from "@modules/ai-actions/application/service/agent-stats.service";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";

@injectable()
export class ListAgentsUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(AgentStatsService)
    private readonly stats: AgentStatsService,
  ) {}

  async execute(accountId: string): Promise<AgentDTO[]> {
    const [agents, statsOf] = await Promise.all([
      this.agents.list(accountId),
      this.stats.forAccount(accountId),
    ]);
    return agents.map((agent) => agent.toJSON(statsOf(agent.id)));
  }
}
