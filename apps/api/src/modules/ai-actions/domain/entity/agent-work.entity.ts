import type {
  AccountEventType,
  AgentWorkDTO,
  AiActionWorkDTO,
} from "@pingo/shared-types";
import type {
  AgentWorkState,
  WorkSubject,
} from "../value-object/agent-dispatch";

export interface AgentWorkProps {
  id: string;
  subject: WorkSubject;
  /** The name of what it is about, as it is now. */
  label: string | null;
  state: AgentWorkState;
  /** Only the first ones; `eventCount` has them all. */
  events: { id: string; type: AccountEventType; occurredAt: Date }[];
  /** Of all of them, each once, in order. */
  eventTypes: AccountEventType[];
  eventCount: number;
  dueAt: Date;
  attempts: number;
  error: string | null;
  summary: string | null;
  /** What the agent did about it, the oldest first. */
  actions: AgentWorkDTO["actions"];
  createdAt: Date;
  deliveredAt: Date | null;
  finishedAt: Date | null;
  via?: "pull" | "webhook" | null;
  confirmedAt?: Date | null;
  requiresConfirmation?: boolean | null;
}

/** What an ADMIN can put in the queue again. */
export const RESENDABLE: readonly AgentWorkState[] = [
  "failed",
  "no_answer",
  "discarded",
];

/** An item of the queue of an agent: a subject, and what happened to it. */
export class AgentWork {
  constructor(private readonly props: AgentWorkProps) {}

  get id(): string {
    return this.props.id;
  }

  get state(): AgentWorkState {
    return this.props.state;
  }

  get createdAt(): Date {
    return this.props.createdAt;
  }

  /** What an action shows of the work that made the agent do it. */
  toOriginJSON(): AiActionWorkDTO {
    const { id, subject, events, eventTypes, eventCount } = this.toJSON();
    return { id, subject, events, eventTypes, eventCount };
  }

  toJSON(now = new Date()): AgentWorkDTO {
    const { props } = this;
    const { state } = props;
    return {
      id: props.id,
      subject: { ...props.subject, label: props.label },
      // One that is due waits its turn; one being sent waits for the answer.
      status:
        state === "sending" || (state === "gathering" && props.dueAt <= now)
          ? "queued"
          : state,
      events: props.events.map(({ id, type, occurredAt }) => ({
        id,
        type,
        occurredAt: occurredAt.toISOString(),
      })),
      eventTypes: props.eventTypes,
      eventCount: props.eventCount,
      attempts: props.attempts,
      error: props.error,
      summary: props.summary,
      actions: props.actions,
      createdAt: props.createdAt.toISOString(),
      dueAt: props.dueAt.toISOString(),
      deliveredAt: props.deliveredAt?.toISOString() ?? null,
      finishedAt: props.finishedAt?.toISOString() ?? null,
      via: props.via ?? null,
      confirmedAt: props.confirmedAt?.toISOString() ?? null,
      requiresConfirmation: props.requiresConfirmation ?? null,
      canResend: RESENDABLE.includes(state),
    };
  }
}
