import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import { CancelAgentRequestsUseCase } from "@modules/ai-actions/application/use-case/actions/cancel-agent-requests.use-case";
import { userOrigin } from "@modules/activity/domain/value-object/actor";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import type { IAgentWorksRepository } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { agentNotFound } from "./agent-settings";

export interface DeleteAgentInput {
  accountId: string;
  userId: string;
  agentId: string;
}

/**
 * Deletes an agent: it leaves the list and its key stops being accepted. The
 * row stays, so the history and the messages keep its name and colour. Its
 * chats and deals are left with nobody, its queue is put away and what it
 * asked for and nobody answered is cancelled.
 */
@injectable()
export class DeleteAgentUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AgentWorkGateway)
    private readonly work: IAgentWorkGateway,
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(CancelAgentRequestsUseCase)
    private readonly requests: Pick<CancelAgentRequestsUseCase, "execute">,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    userId,
    agentId,
  }: DeleteAgentInput): Promise<void> {
    if (!(await this.agents.softDelete(accountId, agentId))) {
      throw agentNotFound();
    }
    await this.works.discard({ accountId, agentId }, "agent_off");
    await this.requests.execute({ accountId, userId, agentId });
    await this.work.releaseAgent(accountId, agentId, userOrigin(userId));
    this.logger.info({ accountId, userId, agentId }, "agent deleted");
  }
}
