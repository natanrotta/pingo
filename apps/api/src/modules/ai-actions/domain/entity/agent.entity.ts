import {
  type AgentDTO,
  type AgentEventType,
  type AgentHears,
  type AgentPolicy,
  type AgentQueuePauseDTO,
  type AgentReachDTO,
  type AgentStatsDTO,
  type AgentSource,
  type AiActionKind,
  type AiActionMode,
  DEFAULT_AGENT_HEARS,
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
  /** Only what differs from the defaults needs to be here. */
  hears: Partial<AgentHears>;
  reach: AgentReachDTO;
  /** What happened before it does not wake the agent. */
  hearsSince: Date;
  queuePaused: { at: Date; reason: AgentQueuePauseDTO["reason"] } | null;
  confirmsDone: boolean;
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

  /** Everything that can wake it, and whether it does. */
  get hears(): AgentHears {
    return { ...DEFAULT_AGENT_HEARS, ...this.props.hears };
  }

  get reach(): AgentReachDTO {
    return this.props.reach;
  }

  /** A work ends when the agent says so, not when it is accepted. */
  get confirmsDone(): boolean {
    return this.props.confirmsDone;
  }

  /** Something may be put in its queue. */
  get takesWork(): boolean {
    return this.active && !this.isDeleted && this.props.queuePaused === null;
  }

  get isQueuePaused(): boolean {
    return this.props.queuePaused !== null;
  }

  isWokenBy(type: AgentEventType, at: Date): boolean {
    return this.takesWork && this.hears[type] && at >= this.props.hearsSince;
  }

  /** Every action of the catalog, with what this agent may do about it. */
  get policy(): AgentPolicy {
    return {
      ...DEFAULT_AGENT_POLICY,
      ...this.props.policy,
      schedule_message: this.modeOf("schedule_message"),
    };
  }

  /** Until it has a choice of its own, a message sent later follows the one of
   *  a message sent now: it is no way around it. */
  modeOf(kind: AiActionKind): AiActionMode {
    const chosen = this.props.policy[kind];
    if (chosen) return chosen;
    return kind === "schedule_message"
      ? this.modeOf("send_message")
      : DEFAULT_AGENT_POLICY[kind];
  }

  /** A message to a group that goes later is both things of the policy:
   *  blocking either one stops it. */
  maySchedule(toGroup: boolean): boolean {
    return (
      this.modeOf("schedule_message") !== "blocked" &&
      (!toGroup || this.modeOf("send_group_message") !== "blocked")
    );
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
      hears: this.hears,
      reach: this.reach,
      queuePaused: this.props.queuePaused && {
        at: this.props.queuePaused.at.toISOString(),
        reason: this.props.queuePaused.reason,
      },
      confirmsDone: this.confirmsDone,
      createdAt: this.props.createdAt.toISOString(),
      stats,
    };
  }
}
