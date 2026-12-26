/**
 * The queue of an agent: what happened to what is its own, gathered by
 * subject (a deal, a contact, a chat, an action it asked for, a mass
 * operation, a device whose chats wait). Each item is a work: it goes to the agent's URL, or waits for
 * the agent to take it (`work_next`).
 */

import {
  type AccountEventType,
  MESSAGE_EVENT_TYPES,
} from "./account-events.js";
import type {
  AccountEventMessage,
  AccountWebhookPauseReason,
} from "./account-webhooks.js";
import type { AiActionStatus } from "./ai-actions.js";

/** What an agent can be woken by. What agents ask for is not here: the agent
 *  that asked has its answer already. Nor is an e-mail delivered, which asks
 *  for nothing. */
export const AGENT_EVENT_TYPES = [
  "action.decided",
  "handoff.assumed",
  "handoff.closed",
  "deal.assigned",
  "deal.created",
  "deal.updated",
  "deal.tagged",
  "deal.untagged",
  "deal.stage_moved",
  "deal.won",
  "deal.lost",
  "deal.reopened",
  "deal.removed",
  "deal.stalled",
  "deal.note_added",
  "lead.received",
  "chat.assigned",
  "chat.started",
  "chat.updated",
  "chat.deleted",
  "chats.waiting",
  ...MESSAGE_EVENT_TYPES,
  /** Of the messages it scheduled itself. */
  "scheduled_message.sent",
  "scheduled_message.failed",
  "scheduled_message.canceled",
  "contact.created",
  "contact.updated",
  "contact.tagged",
  "contact.untagged",
  "contact.merged",
  "contact.deleted",
  "email.opened",
  "email.clicked",
  "email.bounced",
  "email.complained",
  "email.unsubscribed",
] as const satisfies readonly AccountEventType[];

export type AgentEventType = (typeof AGENT_EVENT_TYPES)[number];

export type AgentHears = Record<AgentEventType, boolean>;

const HEARD_BY_DEFAULT: readonly AgentEventType[] = [
  "action.decided",
  "scheduled_message.failed",
  "scheduled_message.canceled",
];

/** A new agent is told only what became of what it asked for; that a message
 *  went out as scheduled asks for nothing. */
export const DEFAULT_AGENT_HEARS: AgentHears = Object.fromEntries(
  AGENT_EVENT_TYPES.map((type) => [type, HEARD_BY_DEFAULT.includes(type)]),
) as AgentHears;

/** Whose events wake it. Always its own; `unassigned` adds what is with
 *  nobody, of these pipelines and devices only (none chosen: all). */
export interface AgentReachDTO {
  unassigned: boolean;
  pipelineIds: string[];
  deviceIds: string[];
}

export interface AgentQueuePauseDTO {
  at: string;
  reason: AccountWebhookPauseReason;
}

export const AGENT_WORK_SUBJECTS = [
  "deal",
  "contact",
  "chat",
  "action",
  "batch",
  "device",
] as const;

export type AgentWorkSubjectType = (typeof AGENT_WORK_SUBJECTS)[number];

/**
 * `gathering` still waits for more of the same subject, `held` is stopped by
 * the brake of loops, `queued` waits its turn or a new attempt, `delivered` is
 * with the agent, and `no_answer` went 30 minutes without its word.
 */
export const AGENT_WORK_STATUSES = [
  "gathering",
  "held",
  "queued",
  "delivered",
  "done",
  "no_answer",
  "failed",
  "discarded",
] as const;

export type AgentWorkStatus = (typeof AGENT_WORK_STATUSES)[number];

/** Events a work carries; past them it says how many more there were. */
export const MAX_WORK_EVENTS = 50;

/** Why a work stopped, when it was not the delivery that failed: too many of
 *  its subject in an hour, the queue paused, the agent or a module off, a week
 *  waiting, or taken again and again without `work_done`. */
export const AGENT_WORK_STOPS = [
  "loop",
  "paused",
  "agent_off",
  "module_off",
  "too_old",
  "never_finished",
] as const;

export type AgentWorkStop = (typeof AGENT_WORK_STOPS)[number];

/** `GET /ai/agents/:id/works` item, the newest first. */
export interface AgentWorkDTO {
  id: string;
  subject: {
    type: AgentWorkSubjectType;
    id: string;
    /** The name of the contact, of the group, of the action or of the device,
     *  as it is now. */
    label: string | null;
  };
  status: AgentWorkStatus;
  /** The first ones, in order; `eventCount` has them all. The ones of a
   *  message leave with it (`MESSAGE_EVENT_DAYS`). */
  events: { id: string; type: AccountEventType; occurredAt: string }[];
  /** The type of every event, each once, in order. */
  eventTypes: AccountEventType[];
  eventCount: number;
  /** Times it was sent, or taken with `work_next`. */
  attempts: number;
  /** Why it failed, was discarded or is held. While queued, the last
   *  delivery error if the webhook is being retried. */
  error: string | null;
  /** What the agent said when it finished. */
  summary: string | null;
  /** What it did about it, the oldest first: the calls that named this work. */
  actions: { id: string; title: string; status: AiActionStatus }[];
  createdAt: string;
  /** When it is due. During delivery this is the next retry or lease expiry. */
  dueAt: string;
  deliveredAt: string | null;
  finishedAt: string | null;
  /** Receipt is distinct from the explicit work_done acknowledgement. */
  via?: "pull" | "webhook" | null;
  confirmedAt?: string | null;
  requiresConfirmation?: boolean | null;
  /** Can be put in the queue again, by hand. */
  canResend: boolean;
}

export interface AgentWorksDTO {
  items: AgentWorkDTO[];
  nextCursor: string | null;
}

/** What tells the agent, before it reads the rest, what happened and to what:
 *  in the same place of every body it gets. */
export interface AgentWorkFactsDTO {
  workId: string;
  agentId: string;
  /** What happened, each type once, in order (`deal.assigned`, …). */
  eventTypes: AccountEventType[];
  /** The records it is about; null when there is none, or not only one. */
  contactId: string | null;
  dealId: string | null;
  pipelineId: string | null;
  chatId: string | null;
}

/** What wakes an agent. It says what changed, not how things are now: the
 *  agent reads that before it acts. */
export interface AgentWorkMessage {
  /** The work's id: the same on every attempt. */
  eventId: string;
  type: "agent.work";
  timestamp: string;
  data: AgentWorkFactsDTO & {
    /** `batch`: a mass operation, read whole with `events_list`. `device`: its
     *  chats that wait, read with `chats_waiting`. */
    subject: { type: AgentWorkSubjectType; id: string };
    /** Each with who did it, when, and what changed. */
    events: AccountEventMessage[];
    moreEvents: number;
  };
}

/** What became of a request of the agent, told once: it ran, it was refused,
 *  or nobody answered it in time. */
export interface ActionDecidedMessage {
  /** `<actionId>:decided`. */
  eventId: string;
  type: "action.decided";
  timestamp: string;
  data: AgentWorkFactsDTO & {
    actionId: string;
    actionType: string;
    decision: "approved" | "refused" | "expired";
    /** Null when it expired. */
    decidedVia: string | null;
    /** Refused, but the chat or the deal is still the agent's: it can change
     *  what `reason` says and ask again. False in a refusal: they are now of
     *  who refused. */
    adjust: boolean;
    /** Written by the person, for the agent. */
    reason: string | null;
    result: "executed" | "failed" | null;
    error: string | null;
    campaignId: string | null;
    occurredAt: string;
  };
}

/** The body of a work, by webhook or by `work_next`. */
export type AgentQueueMessage = AgentWorkMessage | ActionDecidedMessage;

/** Authorized projection of one work. Sequence is scoped to its account. */
export interface AgentWorkEventsDTO {
  events: AccountEventMessage[];
  nextAfter: number | null;
  /** At least one original reference was never stored or has expired. */
  incomplete: boolean;
}

export interface AgentAttemptDTO {
  id: string;
  via: "webhook" | "pull";
  attempt: number;
  outcome:
    | "sending"
    | "reserved"
    | "accepted"
    | "confirmed"
    | "retry"
    | "failed"
    | "expired"
    | "cancelled"
    | "interrupted";
  startedAt: string;
  finishedAt: string | null;
  httpCode: number | null;
  error: string | null;
  nextAt: string | null;
}
export interface AgentAttemptsDTO {
  items: AgentAttemptDTO[];
  nextCursor: string | null;
}

export interface AgentExecutionsDTO {
  items: (AgentWorkDTO["actions"][number] & { createdAt: string })[];
  nextCursor: string | null;
}
