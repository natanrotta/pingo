import { eventPayload } from "./event-contract";
import type {
  AccountEventMessage,
  AccountEventPayloads,
  AccountEventSource,
  AccountEventSubjectDTO,
  AccountEventType,
  AssigneeDTO,
} from "@pingo/shared-types";

/** An event as it is read to leave Pingo: ids, and an agent's key and name. */
export interface AccountEventRecord {
  id: string;
  /** `null` until the relay gives its position. */
  seq: number | null;
  /** Internal per-deal copy of a chat start, even across relay pages. */
  duplicateStart?: boolean;
  type: AccountEventType;
  actor: AccountEventSubjectDTO["assignee"];
  source: AccountEventSource;
  subject: AccountEventSubjectDTO;
  payload: AccountEventPayloads[AccountEventType];
  occurredAt: Date;
}

const memberId = (assignee: AssigneeDTO | null | undefined) =>
  !assignee
    ? null
    : assignee.type === "user"
      ? { type: "user", id: assignee.id }
      : { type: "agent", id: assignee.id, name: assignee.name };

/**
 * The body of an event, the same for a webhook of the account and for
 * `events_list`. Two things stay inside: the title of what an agent asked,
 * free text that may name a person (it is in the action, by `aiActionId`),
 * and the name of a member of the team.
 */
export function toEventMessage(
  { id, type, actor, source, subject, payload, occurredAt }: AccountEventRecord,
  seq: number,
): AccountEventMessage {
  // A start is on every open deal of the contact: one event, whose id is what
  // its rows share. It is about the chat and none of the deals, and not a mass
  // operation.
  const isStart = type === "chat.started";
  const facts: Record<string, unknown> = { ...eventPayload(type, payload) };
  delete facts["title"];
  const { to, from } = facts as Record<
    "to" | "from",
    AssigneeDTO | null | undefined
  >;
  return {
    eventId: (isStart && subject.batchId) || id,
    type,
    seq,
    timestamp: occurredAt.toISOString(),
    actor,
    source,
    data: {
      ...subject,
      ...(isStart && { batchId: null, dealId: null, pipelineId: null }),
      ...facts,
      ...((type === "deal.assigned" || type === "chat.assigned") && {
        to: memberId(to),
        from: memberId(from),
      }),
    },
    // The type and its payload were paired by who recorded the event.
  } as AccountEventMessage;
}
