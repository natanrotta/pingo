import { inject, injectable } from "tsyringe";
import {
  type AgentSavedResponseDTO,
  MAX_AGENTS_PER_ACCOUNT,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { CreateAgentDTO } from "@modules/ai-actions/application/dto/agent.dto";
import { agentWebhookSecretContext } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import { agentKeyFromName } from "@modules/ai-actions/domain/value-object/agent-key";
import { BadRequestError, ConflictError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import {
  assertPolicyAllowed,
  generateAgentWebhookSecret,
} from "./agent-settings";

export interface CreateAgentInput extends CreateAgentDTO {
  accountId: string;
  userId: string;
}

/**
 * Creates an agent from the dashboard. Its key comes from its name; when
 * another agent already has it, a number is added ("sdr-bot-2").
 */
@injectable()
export class CreateAgentUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute({
    accountId,
    userId,
    ...input
  }: CreateAgentInput): Promise<AgentSavedResponseDTO> {
    assertPolicyAllowed(input.policy);
    const base = agentKeyFromName(input.name);
    if (!base) {
      throw new BadRequestError(
        "The name must have at least two letters or digits",
        undefined,
        ErrorCodes.AGENT_KEY_INVALID,
      );
    }
    if ((await this.agents.count(accountId)) >= MAX_AGENTS_PER_ACCOUNT) {
      throw new ConflictError(
        "The account reached its limit of agents",
        undefined,
        ErrorCodes.AGENT_LIMIT_REACHED,
      );
    }

    const created = await this.agents.create({
      ...input,
      accountId,
      key: await this.freeKey(accountId, base),
      source: "dashboard",
    });
    let secret: string | undefined;
    if (input.responseWebhookUrl) {
      secret = generateAgentWebhookSecret();
      await this.agents.update(accountId, created.id, {
        responseWebhookSecret: this.cipher.seal(
          agentWebhookSecretContext(created.id),
          secret,
        ),
      });
    }
    this.logger.info(
      { accountId, userId, agentId: created.id },
      "agent created",
    );
    return {
      agent: created.toJSON(),
      ...(secret && { responseWebhookSecret: secret }),
    };
  }

  private async freeKey(accountId: string, base: string): Promise<string> {
    for (let n = 1; n <= MAX_AGENTS_PER_ACCOUNT + 1; n += 1) {
      const key = n === 1 ? base : `${base.slice(0, 58)}-${n}`;
      if (!(await this.agents.findByKey(accountId, key))) return key;
    }
    throw new ConflictError(
      "An agent with this ID already exists",
      undefined,
      ErrorCodes.AGENT_KEY_TAKEN,
    );
  }
}
