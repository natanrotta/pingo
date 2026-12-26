/**
 * What happens in an account's CRM, one fact each: written once, in the
 * transaction of the change, and never edited. The history of a deal or of a
 * contact is these rows.
 */

import type { AssigneeDTO } from "./assignee.js";
import type { ContactSource } from "./contacts.js";
import type { StoredMessageType } from "./conversations.js";
import type { DeviceType } from "./devices.js";
import type { EmailCampaignPauseReason } from "./email-marketing.js";
import type { WaitingReason } from "./events.js";
import type { PlatformFeature } from "./features.js";

/**
 * What happens to a message of a chat, one fact each, on every channel. They
 * are told, not kept: they are in no history, and leave the log after
 * `MESSAGE_EVENT_DAYS`. An import of old messages tells none.
 */
export const MESSAGE_EVENT_TYPES = [
  "chat.message_received",
  /** The channel took it. */
  "chat.message_sent",
  "chat.message_delivered",
  "chat.message_read",
  "chat.message_failed",
  "chat.message_edited",
  /** For everyone. */
  "chat.message_deleted",
  "chat.message_reacted",
] as const;

export type MessageEventType = (typeof MESSAGE_EVENT_TYPES)[number];

export const MESSAGE_EVENT_DAYS = 30;

/**
 * What a contact did with an e-mail of a campaign. Told, not kept, as the
 * messages are: what stays is in the campaign and in the contact's e-mails. A
 * click is also an open, told only as a click; one a machine made is not told.
 */
export const EMAIL_EVENT_TYPES = [
  "email.delivered",
  "email.opened",
  "email.clicked",
  "email.bounced",
  /** Marked as spam. */
  "email.complained",
  "email.unsubscribed",
] as const;

export type EmailEventType = (typeof EMAIL_EVENT_TYPES)[number];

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
  /** In the same stage for the days its pipeline says, told once per stay. */
  "deal.stalled",
  /** Its text is read in the deal. */
  "deal.note_added",
  /** A submission to an inbound webhook of a pipeline, even one that made
   *  nothing new. */
  "lead.received",
  "chat.started",
  "chat.assigned",
  "chat.updated",
  "chat.deleted",
  ...MESSAGE_EVENT_TYPES,
  /** Chats of an agent that wait for an answer, in one device. Told to that
   *  agent: the ones with nobody are the device's own notice (`onWaiting`). */
  "chats.waiting",
  /** What became of a message that waited for its time. */
  "scheduled_message.sent",
  "scheduled_message.failed",
  /** Before its time: by who scheduled it, by a member, or by the answer of
   *  the person. */
  "scheduled_message.canceled",
  ...EMAIL_EVENT_TYPES,
  /** Sent for the first time, or again after a pause. */
  "email_campaign.started",
  "email_campaign.paused",
  "email_campaign.completed",
  "action.requested",
  "action.decided",
  "action.failed",
  "handoff.opened",
  "handoff.assumed",
  /** Nobody took it: a person gave it back, or the agent gave it up. */
  "handoff.closed",
] as const;

export type AccountEventType = (typeof ACCOUNT_EVENT_TYPES)[number];

export const isMessageEvent = (
  type: AccountEventType,
): type is MessageEventType =>
  (MESSAGE_EVENT_TYPES as readonly string[]).includes(type);

export type EmailCampaignEventType =
  | "email_campaign.started"
  | "email_campaign.paused"
  | "email_campaign.completed";

const isAboutEmail = (
  type: AccountEventType,
): type is EmailEventType | EmailCampaignEventType => type.startsWith("email");

export type ScheduledMessageEventType =
  | "scheduled_message.sent"
  | "scheduled_message.failed"
  | "scheduled_message.canceled";

export const isScheduledMessageEvent = (
  type: AccountEventType,
): type is ScheduledMessageEventType => type.startsWith("scheduled_message.");

/** What a history shows: not what is only told, nor the e-mails, which have
 *  their own list. */
export type HistoryEventType = Exclude<
  AccountEventType,
  | MessageEventType
  | EmailEventType
  | EmailCampaignEventType
  | ScheduledMessageEventType
  | "chats.waiting"
>;

export const HISTORY_EVENT_TYPES = ACCOUNT_EVENT_TYPES.filter(
  (type): type is HistoryEventType =>
    !isMessageEvent(type) &&
    !isAboutEmail(type) &&
    !isScheduledMessageEvent(type) &&
    type !== "chats.waiting",
);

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
export const HISTORY_EVENT_KINDS = [
  "contact",
  "deal",
  "chat",
  "agent",
] as const;

export type HistoryEventKind = (typeof HISTORY_EVENT_KINDS)[number];

export const ACCOUNT_EVENT_KINDS = [...HISTORY_EVENT_KINDS, "email"] as const;

export type AccountEventKind = (typeof ACCOUNT_EVENT_KINDS)[number];

export const accountEventKind = (type: AccountEventType): AccountEventKind => {
  if (isAboutEmail(type)) return "email";
  if (isScheduledMessageEvent(type)) return "chat";
  const [subject] = type.split(".");
  if (subject === "lead") return "deal";
  if (subject === "chats") return "chat";
  return subject === "contact" || subject === "deal" || subject === "chat"
    ? subject
    : "agent";
};

const KIND_FEATURES = {
  contact: "CONTACTS",
  deal: "PIPELINE",
  chat: "INBOX",
  agent: "AI_ACTIONS",
  email: "EMAIL_MARKETING",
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
      (type !== "lead.received" || features.includes("PIPELINE_WEBHOOKS")) &&
      (!isScheduledMessageEvent(type) ||
        features.includes("SCHEDULED_MESSAGES")) &&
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

/** Which chat, and where. The last two are absent on what happened before
 *  they were kept. */
export interface ChatPayloadDTO {
  chatId: string;
  channel: DeviceType;
  deviceId?: string;
  isGroup?: boolean;
}

/** Which message, and whose. What it says is read with its chat. */
export interface MessagePayloadDTO extends ChatPayloadDTO {
  deviceId: string;
  messageId: string;
  messageType: StoredMessageType;
  isGroup: boolean;
  /** Who did it (sent, edited, deleted, reacted); of a delivery, a read or a
   *  failure, who had sent it. `contact` is also a member of a group, `device`
   *  the phone or another tool on the same number. */
  by: "contact" | "user" | "agent" | "api" | "device";
}

/** Which scheduled message, and who scheduled it. */
export interface ScheduledMessagePayloadDTO extends ChatPayloadDTO {
  deviceId: string;
  isGroup: boolean;
  scheduledMessageId: string;
  /** The time it was for. */
  scheduledAt: string;
  author:
    { type: "user"; id: string } | { type: "agent"; id: string; name: string };
}

/** Which e-mail: the recipient is one contact of one campaign. */
export interface EmailPayloadDTO {
  recipientId: string;
  campaignName: string;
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
  "deal.stalled": {
    stageId: string;
    stageName: string;
    stageEnteredAt: string;
    /** What its pipeline calls stalled, at that moment. */
    stalledDays: number;
  };
  "deal.note_added": { noteId: string };
  "lead.received": {
    webhookId: string;
    webhookName: string;
    contact: "created" | "reused";
    /** Null when the webhook makes no deal. */
    deal: "created" | "reused" | null;
    /** What became of the assignee the webhook gives. `kept`: the deal was
     *  with somebody already. `unavailable`: the one chosen is off, or left
     *  the account, so the lead is with nobody. `none`: none is chosen. */
    assignment: "assigned" | "kept" | "unavailable" | "none";
  };
  "chat.started": ChatPayloadDTO & {
    by: "contact" | "user" | "agent" | "device";
  };
  "chat.assigned": AssignedPayloadDTO & ChatPayloadDTO;
  /** Of a group: a person's are the contact's. */
  "chat.updated": ChatPayloadDTO & { fields: ("name" | "avatar")[] };
  "chat.deleted": ChatPayloadDTO;
  "chat.message_received": MessagePayloadDTO;
  "chat.message_sent": MessagePayloadDTO;
  "chat.message_delivered": MessagePayloadDTO;
  "chat.message_read": MessagePayloadDTO;
  /** `reason` is Pingo's or the channel's code for it. */
  "chat.message_failed": MessagePayloadDTO & { reason: string | null };
  "chat.message_edited": MessagePayloadDTO;
  "chat.message_deleted": MessagePayloadDTO;
  /** `by` is who reacted. The two of the message are null when it is not
   *  stored. */
  "chat.message_reacted": Omit<
    MessagePayloadDTO,
    "messageId" | "messageType"
  > & {
    messageId: string | null;
    messageType: StoredMessageType | null;
    removed: boolean;
  };
  /** They had not been told yet. */
  "chats.waiting": {
    channel: DeviceType;
    deviceId: string;
    deviceName: string;
    reason: WaitingReason;
    /** How many of them. */
    chats: number;
    /** When the oldest message that was not told yet was sent. */
    waitingSince: string;
  };
  /** `messageId` is the message of the chat it became. */
  "scheduled_message.sent": ScheduledMessagePayloadDTO & { messageId: string };
  /** `reason` is Pingo's code for it. Nothing sends it again by itself. */
  "scheduled_message.failed": ScheduledMessagePayloadDTO & { reason: string };
  "scheduled_message.canceled": ScheduledMessagePayloadDTO & {
    reason: "replied" | "canceled" | "chat_deleted";
  };
  "email.delivered": EmailPayloadDTO;
  /** One for each time. */
  "email.opened": EmailPayloadDTO;
  /** The address, without its query; null when it was not told. */
  "email.clicked": EmailPayloadDTO & { link: string | null };
  /** `permanent`, or another kind that may deliver next time. */
  "email.bounced": EmailPayloadDTO & { reason: string | null };
  "email.complained": EmailPayloadDTO;
  "email.unsubscribed": EmailPayloadDTO;
  "email_campaign.started": { campaignName: string; resumed: boolean };
  "email_campaign.paused": {
    campaignName: string;
    reason: EmailCampaignPauseReason;
  };
  "email_campaign.completed": { campaignName: string };
  /** An agent asked for a person's yes. */
  "action.requested": { kind: string; title: string };
  /** How a request stopped waiting. `via` is null when nobody answered it.
   *  `adjust`: refused, for the agent to change it and ask again. */
  "action.decided": {
    kind: string;
    outcome: "approved" | "refused" | "expired" | "cancelled";
    via: "dashboard" | "whatsapp" | null;
    adjust?: boolean;
  };
  /** Why is in the action, by its `aiActionId`. */
  "action.failed": { kind: string; title: string };
  /** An agent passed its work on to a person, for the reason it wrote. */
  "handoff.opened": { title: string };
  "handoff.assumed": { via: "dashboard" | "whatsapp" };
  "handoff.closed": { title: string };
}

/** One line of a history. The text is written by the dashboard. */
export type AccountEventDTO = {
  [Type in HistoryEventType]: {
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
}[HistoryEventType];

/** `GET /deals/:id/history` and `GET /contacts/:id/history` 200: the newest
 *  first. */
export interface AccountHistoryDTO {
  events: AccountEventDTO[];
  /** Of a deal: the text of each note the lines tell of, by its id. */
  notes?: Record<string, string>;
}
