/**
 * What happens in an account's CRM, one fact each: written once, in the
 * transaction of the change, and never edited. The history of a deal or of a
 * contact is these rows.
 */

import type { AssigneeDTO } from "./assignee.js";
import type { ContactSource } from "./contacts.js";
import type { DeviceType } from "./devices.js";
import type { PlatformFeature } from "./features.js";

export const ACCOUNT_EVENT_TYPES = [
  "contact.created",
  "contact.updated",
  "contact.tagged",
  "contact.untagged",
  "contact.merged",
  "contact.deleted",
  "deal.created",
  "deal.updated",
  "deal.tagged",
  "deal.untagged",
  "deal.stage_moved",
  "deal.won",
  "deal.lost",
  "deal.reopened",
  "deal.assigned",
  "deal.removed",
  "chat.started",
  "chat.assigned",
  "action.requested",
  "action.decided",
  "action.failed",
  "handoff.opened",
  "handoff.assumed",
] as const;

export type AccountEventType = (typeof ACCOUNT_EVENT_TYPES)[number];

/** The surface a change came through: `whatsapp` is an answer to a notice,
 *  `system` is Pingo itself. */
export const ACCOUNT_EVENT_SOURCES = [
  "dashboard",
  "mcp",
  "api",
  "whatsapp",
  "import",
  "webhook",
  "system",
] as const;

export type AccountEventSource = (typeof ACCOUNT_EVENT_SOURCES)[number];

/** What a history is filtered by. `agent` is what an agent asked for and what
 *  became of it. */
export const ACCOUNT_EVENT_KINDS = [
  "contact",
  "deal",
  "chat",
  "agent",
] as const;

export type AccountEventKind = (typeof ACCOUNT_EVENT_KINDS)[number];

export const accountEventKind = (type: AccountEventType): AccountEventKind => {
  const [subject] = type.split(".");
  return subject === "contact" || subject === "deal" || subject === "chat"
    ? subject
    : "agent";
};

const KIND_FEATURES = {
  contact: "CONTACTS",
  deal: "PIPELINE",
  chat: "INBOX",
  agent: "AI_ACTIONS",
} as const satisfies Record<AccountEventKind, PlatformFeature>;

/** What a reader with these modules sees of the log: an event is read by who
 *  reads the module it tells about, and a tag by who reads the tags. */
export const readableEventTypes = (
  features: readonly PlatformFeature[],
  readsTags = features.includes("TAGS"),
): AccountEventType[] =>
  ACCOUNT_EVENT_TYPES.filter(
    (type) =>
      features.includes(KIND_FEATURES[accountEventKind(type)]) &&
      (readsTags || !type.endsWith("tagged")),
  );

/** A tag or a custom field, with its label of the moment. */
export interface EventLabelDTO {
  id: string;
  label: string;
}

/** What changed in the custom fields of a record: which fields, never their
 *  values. */
export interface CustomFieldsChangeDTO {
  /** The fields answered, changed or cleared; the one taken out, with
   *  `template.change: "field_removed"`. */
  customFields?: EventLabelDTO[];
  template?: {
    id: string;
    name: string;
    change: "linked" | "unlinked" | "upgraded" | "field_removed";
  };
}

/** Who it went to and who had it. `taken` when the author took it itself. */
export interface AssignedPayloadDTO {
  to: AssigneeDTO | null;
  from: AssigneeDTO | null;
  taken: boolean;
}

/**
 * Ids, states and the names of the moment. Never the text of a message, the
 * value of a custom field, or who a contact is (name, phone, e-mail): this
 * log is for good.
 */
export interface AccountEventPayloads {
  "contact.created": { source: ContactSource };
  /** Which of its own fields changed; none when only a custom one did. */
  "contact.updated": CustomFieldsChangeDTO & {
    fields?: ("name" | "email" | "phone" | "avatar")[];
  };
  "contact.tagged": { tags: EventLabelDTO[] };
  "contact.untagged": { tags: EventLabelDTO[] };
  /** Another record of the same person became part of this contact. */
  "contact.merged": { fromContactId: string };
  "contact.deleted": Record<string, never>;
  "deal.created": {
    pipelineId: string;
    pipelineName: string;
    stageId: string;
    stageName: string;
  };
  "deal.updated": CustomFieldsChangeDTO & {
    valueCents?: { from: number | null; to: number | null };
  };
  "deal.tagged": { tags: EventLabelDTO[] };
  "deal.untagged": { tags: EventLabelDTO[] };
  "deal.stage_moved": {
    fromStageId: string;
    fromStageName: string;
    toStageId: string;
    toStageName: string;
  };
  "deal.won": Record<string, never>;
  "deal.lost": { reason: string | null };
  "deal.reopened": { stageId: string; stageName: string };
  "deal.assigned": AssignedPayloadDTO;
  "deal.removed": { pipelineName: string; stageName: string };
  "chat.started": {
    by: "contact" | "user" | "agent" | "device";
    channel: DeviceType;
    chatId: string;
  };
  "chat.assigned": AssignedPayloadDTO & { channel: DeviceType; chatId: string };
  /** An agent asked for a person's yes. */
  "action.requested": { kind: string; title: string };
  "action.decided": {
    kind: string;
    outcome: "approved" | "refused";
    via: "dashboard" | "whatsapp";
  };
  /** Why is in the action, by its `aiActionId`. */
  "action.failed": { kind: string; title: string };
  /** An agent passed its work on to a person, for the reason it wrote. */
  "handoff.opened": { title: string };
  "handoff.assumed": { via: "dashboard" | "whatsapp" };
}

/** One line of a history. The text is written by the dashboard. */
export type AccountEventDTO = {
  [Type in AccountEventType]: {
    id: string;
    type: Type;
    /** Who did it; `null` is Pingo or the contact. */
    actor: AssigneeDTO | null;
    source: AccountEventSource;
    /** The agent's action it came from: the line opens it. */
    aiActionId: string | null;
    /** The pipeline of the deal it is about, by its name of now. */
    pipelineName: string | null;
    payload: AccountEventPayloads[Type];
    occurredAt: string;
  };
}[AccountEventType];

/** `GET /deals/:id/history` and `GET /contacts/:id/history` 200: the newest
 *  first. */
export interface AccountHistoryDTO {
  events: AccountEventDTO[];
}
