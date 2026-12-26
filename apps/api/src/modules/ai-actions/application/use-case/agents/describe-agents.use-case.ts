import { inject, injectable } from "tsyringe";
import {
  AGENT_EVENT_TYPES,
  type AgentEventType,
  AI_ACTION_KINDS,
  type AiActionGroup,
  type AiActionKind,
  type AiActionMode,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import { agentNotFound } from "./agent-settings";

export interface AgentActionView {
  action: AiActionKind;
  group: AiActionGroup;
  mode: AiActionMode;
  /** The MCP tools that perform it. */
  tools: readonly string[];
}

/** What an orchestrator reads to give each agent only what it may use. */
export interface AgentPolicyView {
  id: string;
  key: string;
  name: string;
  active: boolean;
  /** Whether its queue is sent to it. The URL and the secret stay out. */
  hasResponseWebhook: boolean;
  /** What wakes it. */
  hears: AgentEventType[];
  actions: AgentActionView[];
}

const describe = (agent: Agent): AgentPolicyView => ({
  id: agent.id,
  key: agent.key,
  name: agent.name,
  active: agent.active,
  hasResponseWebhook: agent.responseWebhookUrl !== null,
  hears: AGENT_EVENT_TYPES.filter((type) => agent.hears[type]),
  actions: AI_ACTION_KINDS.map(({ key, group, tools }) => ({
    action: key,
    group,
    mode: agent.modeOf(key),
    tools,
  })),
});

/** The agents of the account and, for each one, what its policy says about
 *  every action. Reads only: no agent is created or changed here. */
@injectable()
export class DescribeAgentsUseCase {
  constructor(
    @inject(DI_TOKENS.AgentsRepository)
    private readonly agents: IAgentsRepository,
  ) {}

  async execute(accountId: string): Promise<AgentPolicyView[]> {
    return (await this.agents.list(accountId)).map(describe);
  }

  async one(accountId: string, key: string): Promise<AgentPolicyView> {
    const agent = await this.agents.findByKey(accountId, key);
    if (!agent) throw agentNotFound();
    return describe(agent);
  }
}
