import { inject, injectable } from "tsyringe";
import type { AgentSavedResponseDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { UpdateAgentDTO } from "@modules/ai-actions/application/dto/agent.dto";
import { AgentStatsService } from "@modules/ai-actions/application/service/agent-stats.service";
import { CancelAgentRequestsUseCase } from "@modules/ai-actions/application/use-case/actions/cancel-agent-requests.use-case";
import {
  type Agent,
  agentWebhookSecretContext,
} from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentWorksRepository } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type {
  IAgentsRepository,
  UpdateAgentData,
} from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import {
  agentNotFound,
  assertPolicyAllowed,
  generateAgentWebhookSecret,
} from "./agent-settings";

export interface UpdateAgentInput extends UpdateAgentDTO {
  accountId: string;
  userId: string;
  agentId: string;
}

/**
 * Changes an agent. Only the actions that are sent change in its policy. A new
 * webhook URL gets a new secret, returned here once; clearing the URL clears
 * the secret. An agent that is turned off keeps its chats and deals: the user
 * takes each one when it wants ("Assumir agora"); what it asked for and nobody
 * answered is cancelled. Turned off, or with its
 * queue paused, it hears nothing, and what it was not given yet is put away:
 * when it is back, it starts from then.
 */
@injectable()
export class UpdateAgentUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.AgentWorksRepository)
    private readonly works: IAgentWorksRepository,
    @inject(AgentStatsService)
    private readonly stats: AgentStatsService,
    @inject(CancelAgentRequestsUseCase)
    private readonly requests: Pick<CancelAgentRequestsUseCase, "execute">,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    userId,
    agentId,
    policy,
    hears,
    responseWebhookUrl,
    ...rest
  }: UpdateAgentInput): Promise<AgentSavedResponseDTO> {
    const current = await this.agents.findById(accountId, agentId);
    if (!current) throw agentNotFound();

    const data: UpdateAgentData = { ...rest };
    if (policy) {
      assertPolicyAllowed(policy);
      data.policy = { ...current.policy, ...policy };
    }
    if (hears) data.hears = { ...current.hears, ...hears };
    let secret: string | undefined;
    if (
      responseWebhookUrl !== undefined &&
      responseWebhookUrl !== current.responseWebhookUrl
    ) {
      data.responseWebhookUrl = responseWebhookUrl;
      secret = responseWebhookUrl ? generateAgentWebhookSecret() : undefined;
      data.responseWebhookSecret = secret
        ? this.cipher.seal(agentWebhookSecretContext(agentId), secret)
        : null;
    }

    // What a stop left behind goes before the queue is open again.
    if (!current.takesWork) await this.putAway(current);
    const updated = await this.agents.update(accountId, agentId, data, userId);
    if (!updated) throw agentNotFound();
    // After the change: from here on nothing is added to the queue.
    if (current.takesWork && !updated.takesWork) await this.putAway(updated);
    if (current.active && !updated.active) {
      await this.requests.execute({ accountId, userId, agentId });
    }
    this.logger.info(
      {
        accountId,
        userId,
        agentId,
        active: updated.active,
        queuePaused: updated.isQueuePaused,
        policyChanged: policy !== undefined,
      },
      "agent updated",
    );
    const statsOf = await this.stats.forAccount(accountId);
    return {
      agent: updated.toJSON(statsOf(agentId)),
      ...(secret && { responseWebhookSecret: secret }),
    };
  }

  private putAway({ accountId, id, active }: Agent): Promise<void> {
    return this.works.discard(
      { accountId, agentId: id },
      active ? "paused" : "agent_off",
    );
  }
}
