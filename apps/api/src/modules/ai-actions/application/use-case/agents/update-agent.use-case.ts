import { inject, injectable } from "tsyringe";
import type { AgentSavedResponseDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { UpdateAgentDTO } from "@modules/ai-actions/application/dto/agent.dto";
import { AgentStatsService } from "@modules/ai-actions/application/service/agent-stats.service";
import { agentWebhookSecretContext } from "@modules/ai-actions/domain/entity/agent.entity";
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
 * takes each one when it wants ("Assumir agora").
 */
@injectable()
export class UpdateAgentUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(AgentStatsService)
    private readonly stats: AgentStatsService,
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

    const updated = await this.agents.update(accountId, agentId, data);
    if (!updated) throw agentNotFound();
    this.logger.info(
      {
        accountId,
        userId,
        agentId,
        active: updated.active,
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
}
