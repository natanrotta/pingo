import {
  type AgentDTO,
  type AgentPolicy,
  type AgentStatsDTO,
  type AgentSource,
  type AiActionKind,
  type AiActionMode,
  DEFAULT_AGENT_POLICY,
} from "@pingo/shared-types";

export interface AgentProps {
  id: string;
  accountId: string;
  key: string;
  name: string;
  color: number;
  active: boolean;
  source: AgentSource;
  /** Only what differs from the catalog's defaults needs to be here. */
  policy: Partial<AgentPolicy>;
  responseWebhookUrl: string | null;
  createdAt: Date;
  deletedAt: Date | null;
}

/** The context that seals an agent's webhook secret. */
export const agentWebhookSecretContext = (agentId: string): string =>
  `agent-webhook:${agentId}`;

/** An external agent that works in the account through MCP. Pingo only keeps
 *  who it is and what it may do. */
export class Agent {
  constructor(private readonly props: AgentProps) {}

  get id(): string {
    return this.props.id;
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get key(): string {
    return this.props.key;
  }

  get name(): string {
    return this.props.name;
  }

  get color(): number {
    return this.props.color;
  }

  get active(): boolean {
    return this.props.active;
  }

  get isDeleted(): boolean {
    return this.props.deletedAt !== null;
  }

  get responseWebhookUrl(): string | null {
    return this.props.responseWebhookUrl;
  }

  /** Every action of the catalog, with what this agent may do about it. */
  get policy(): AgentPolicy {
    return { ...DEFAULT_AGENT_POLICY, ...this.props.policy };
  }

  modeOf(kind: AiActionKind): AiActionMode {
    return this.props.policy[kind] ?? DEFAULT_AGENT_POLICY[kind];
  }

  /** A new agent did nothing yet: the numbers come from who lists it. */
  public toJSON(
    stats: AgentStatsDTO = { actions: 0, pending: 0, attending: 0 },
  ): AgentDTO {
    return {
      id: this.id,
      key: this.key,
      name: this.name,
      color: this.color,
      active: this.active,
      source: this.props.source,
      policy: this.policy,
      responseWebhookUrl: this.responseWebhookUrl,
      createdAt: this.props.createdAt.toISOString(),
      stats,
    };
  }
}
