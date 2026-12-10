import { randomInt } from "node:crypto";
import type {
  AiActionBodyDTO,
  AiActionDetailDTO,
  AiActionDTO,
  AiActionEventDTO,
  AiActionEventType,
  AiActionKindOrHandoff,
  AiActionRunMode,
  AiActionStatus,
  AiActionTargetType,
  AiActionVia,
} from "@pingo/shared-types";

export interface AiActionProps {
  id: string;
  accountId: string;
  /** Kept after the agent is deleted. */
  agent: { id: string; key: string; name: string; color: number };
  tokenId: string | null;
  kind: AiActionKindOrHandoff;
  mode: AiActionRunMode;
  status: AiActionStatus;
  title: string;
  summary: string | null;
  reason: string | null;
  /** Frozen when the row is made: an approval runs exactly this. */
  args: unknown;
  chatId: string | null;
  dealId: string | null;
  contactId: string | null;
  campaignId: string | null;
  pipelineId: string | null;
  targetType: AiActionTargetType | null;
  targetLabel: string | null;
  body: AiActionBodyDTO | null;
  result: unknown;
  error: string | null;
  decidedVia: AiActionVia | null;
  decidedBy: { id: string; name: string } | null;
  decidedAt: Date | null;
  code: string;
  createdAt: Date;
}

export interface AiActionEvent {
  id: string;
  type: AiActionEventType;
  detail: Record<string, unknown> | null;
  createdAt: Date;
}

/** The letters and digits of a notice's code: none that reads as another. */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** The four characters a WhatsApp notice quotes. `pick` gives an index
 *  under its argument, and nobody can tell the next one. */
export function newActionCode(
  pick: (max: number) => number = randomInt,
): string {
  return Array.from(
    { length: 4 },
    () => CODE_ALPHABET[pick(CODE_ALPHABET.length)],
  ).join("");
}

/** Something an agent did, tried or asked for through the MCP. */
export class AiAction {
  constructor(private readonly props: AiActionProps) {}

  get id(): string {
    return this.props.id;
  }

  get accountId(): string {
    return this.props.accountId;
  }

  get agentId(): string {
    return this.props.agent.id;
  }

  get kind(): AiActionKindOrHandoff {
    return this.props.kind;
  }

  get mode(): AiActionRunMode {
    return this.props.mode;
  }

  get status(): AiActionStatus {
    return this.props.status;
  }

  get title(): string {
    return this.props.title;
  }

  get agentName(): string {
    return this.props.agent.name;
  }

  get summary(): string | null {
    return this.props.summary;
  }

  get reason(): string | null {
    return this.props.reason;
  }

  get targetLabel(): string | null {
    return this.props.targetLabel;
  }

  /** What a WhatsApp answer names the request by. */
  get code(): string {
    return this.props.code;
  }

  get args(): unknown {
    return this.props.args;
  }

  get chatId(): string | null {
    return this.props.chatId;
  }

  get dealId(): string | null {
    return this.props.dealId;
  }

  get error(): string | null {
    return this.props.error;
  }

  get result(): unknown {
    return this.props.result;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  /** It waits for the user: an approval or a handoff nobody took. */
  get isOpen(): boolean {
    return (
      this.props.status === "pending" || this.props.status === "handoff_open"
    );
  }

  public toJSON(): AiActionDTO {
    const { props } = this;
    return {
      id: props.id,
      agent: props.agent,
      kind: props.kind,
      mode: props.mode,
      status: props.status,
      title: props.title,
      summary: props.summary,
      reason: props.reason,
      target:
        props.targetType && props.targetLabel
          ? { type: props.targetType, label: props.targetLabel }
          : null,
      chatId: props.chatId,
      dealId: props.dealId,
      contactId: props.contactId,
      campaignId: props.campaignId,
      pipelineId: props.pipelineId,
      error: props.error,
      decidedVia: props.decidedVia,
      decidedBy: props.decidedBy,
      decidedAt: props.decidedAt?.toISOString() ?? null,
      code: props.code,
      createdAt: props.createdAt.toISOString(),
    };
  }

  /** `approvalEffect`: what a yes does, given only while it waits for one. */
  public toDetailJSON(
    events: AiActionEvent[],
    approvalEffect: string | null = null,
  ): AiActionDetailDTO {
    return {
      ...this.toJSON(),
      body: this.props.body,
      approvalEffect: this.props.status === "pending" ? approvalEffect : null,
      events: events.map((event): AiActionEventDTO => ({
        id: event.id,
        type: event.type,
        detail: event.detail,
        createdAt: event.createdAt.toISOString(),
      })),
    };
  }
}
