import { inject, injectable } from "tsyringe";
import { MAX_AGENTS_PER_ACCOUNT } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  type ApiAccess,
  canUseAgent,
} from "@modules/account/domain/entity/api-token.entity";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import {
  agentColorFromKey,
  agentNameFromKey,
  isAgentKey,
} from "@modules/ai-actions/domain/value-object/agent-key";
import { BadRequestError, ConflictError, ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";

/**
 * Who an MCP connection is, from the key in its URL. An unknown key becomes a
 * new agent when the token reaches every agent; a token limited to some agents
 * can neither create one nor connect as another. An agent that is turned off
 * is refused: nothing it asks for is done.
 */
@injectable()
export class ResolveAgentUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
    @inject(DI_TOKENS.LoggerProvider)
    private readonly logger: ILoggerProvider,
  ) {}

  async execute(access: ApiAccess, key: string): Promise<Agent> {
    if (!isAgentKey(key)) {
      throw new BadRequestError(
        "Invalid agent id",
        undefined,
        ErrorCodes.AGENT_KEY_INVALID,
      );
    }
    const agent =
      (await this.agents.findByKey(access.accountId, key)) ??
      (await this.create(access, key));
    // The same answer for "not yours" and "does not exist" (R3).
    if (!agent || !canUseAgent(access, agent.id)) {
      throw new ForbiddenError(
        "This token may not use this agent",
        undefined,
        ErrorCodes.AGENT_NOT_ALLOWED,
      );
    }
    if (!agent.active) {
      throw new ForbiddenError(
        "This agent is turned off",
        undefined,
        ErrorCodes.AGENT_INACTIVE,
      );
    }
    return agent;
  }

  private async create(access: ApiAccess, key: string): Promise<Agent | null> {
    if (access.agentAccess !== "all") return null;
    const { accountId } = access;
    if ((await this.agents.count(accountId)) >= MAX_AGENTS_PER_ACCOUNT) {
      throw new ConflictError(
        "The account reached its limit of agents",
        undefined,
        ErrorCodes.AGENT_LIMIT_REACHED,
      );
    }
    try {
      const created = await this.agents.create({
        accountId,
        key,
        name: agentNameFromKey(key),
        color: agentColorFromKey(key),
        active: true,
        source: "mcp",
        policy: {},
        responseWebhookUrl: null,
      });
      this.logger.info(
        { accountId, tokenId: access.tokenId, agentId: created.id },
        "agent created by mcp",
      );
      return created;
    } catch (error) {
      // Two first requests of the same new agent: the other one created it.
      if (error instanceof ConflictError) {
        return this.agents.findByKey(accountId, key);
      }
      throw error;
    }
  }
}
