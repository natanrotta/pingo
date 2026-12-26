/**
 * The account's own webhooks: up to five URLs that hear what happens in the
 * CRM (`account-events.ts`), each choosing the events and the pipelines.
 */

import { isMessageEvent } from "./account-events.js";
import type {
  AccountEventPayloads,
  AccountEventSource,
  AccountEventType,
  AssignedPayloadDTO,
} from "./account-events.js";
import type { WebhookAssigneeDTO, WebhookDeliveryDTO } from "./webhooks.js";

export const MAX_ACCOUNT_WEBHOOKS = 5;

/** Who stopped it: a person (`manual`), too many deliveries given up in a row
 *  (`failures`), or the receiver, with a 410 (`gone`). */
export const ACCOUNT_WEBHOOK_PAUSE_REASONS = [
  "manual",
  "failures",
  "gone",
] as const;

export type AccountWebhookPauseReason =
  (typeof ACCOUNT_WEBHOOK_PAUSE_REASONS)[number];

/** Deliveries given up in a row that pause a webhook. */
export const ACCOUNT_WEBHOOK_MAX_DEAD_IN_A_ROW = 20;

/** `GET /account-webhooks` item, the oldest first. */
export interface AccountWebhookDTO {
  id: string;
  url: string;
  eventTypes: AccountEventType[];
  /** Only the deals of these pipelines; empty is all of them. What is not
   *  about a deal is not filtered. */
  pipelineIds: string[];
  /** While paused, what happens is not queued. */
  paused: { at: string; reason: AccountWebhookPauseReason } | null;
  /** Deliveries given up that can still be sent again. */
  failed: number;
  createdAt: string;
}

/** `POST /account-webhooks` body. */
export interface CreateAccountWebhookDTO {
  url: string;
  eventTypes: AccountEventType[];
  pipelineIds?: string[];
}

/** `POST /account-webhooks` 201: the only time the secret is shown. */
export interface AccountWebhookCreatedDTO {
  webhook: AccountWebhookDTO;
  /** `whsec_…`: checks `X-Signature` and the Standard Webhooks headers. */
  secret: string;
}

/** `PATCH /account-webhooks/:id` 200. */
export interface AccountWebhookSavedDTO {
  webhook: AccountWebhookDTO;
  /** Only when the URL changed, and only here: who had the old address cannot
   *  sign for the new one. */
  secret?: string;
}

/** `PATCH /account-webhooks/:id` body. `paused: false` starts it again: what
 *  happened meanwhile does not go out. */
export interface UpdateAccountWebhookDTO {
  url?: string;
  eventTypes?: AccountEventType[];
  pipelineIds?: string[];
  paused?: boolean;
}

/** `POST /account-webhooks/:id/test` body: sends the example of this event,
 *  marked `test: true`. */
export interface TestAccountWebhookDTO {
  eventType: AccountEventType;
}

/** `GET /account-webhooks/:id/deliveries` item: one given up, the newest
 *  first. */
export type AccountWebhookDeliveryDTO = Omit<WebhookDeliveryDTO, "hook">;

/** `POST /account-webhooks/:id/deliveries/resend` 202. */
export interface ResendAllDeliveriesDTO {
  /** How many go out again. */
  resent: number;
}

/** Who had it and who has it, without a member's name. */
type MessageAssignee =
  | { type: "user"; id: string }
  | { type: "agent"; id: string; name: string }
  | null;

/** What an event is about; `assignee` had it right after. */
export interface AccountEventSubjectDTO {
  contactId: string | null;
  dealId: string | null;
  pipelineId: string | null;
  chatId: string | null;
  campaignId: string | null;
  assignee: WebhookAssigneeDTO;
  aiActionId: string | null;
  batchId: string | null;
}

/** The payload as it leaves Pingo: a title an agent wrote stays inside, and a
 *  member is an id. */
export type AccountEventMessagePayload<Type extends AccountEventType> =
  AccountEventPayloads[Type] extends AssignedPayloadDTO
    ? Omit<AccountEventPayloads[Type], "to" | "from"> & {
        to: MessageAssignee;
        from: MessageAssignee;
      }
    : Omit<AccountEventPayloads[Type], "title">;

/** An event as a webhook of the account and `events_list` give it. */
export type AccountEventMessage<
  Type extends AccountEventType = AccountEventType,
> = {
  [T in Type]: {
    /** The same on every attempt: tell a repeat by it. */
    eventId: string;
    type: T;
    /** Its position in the account, always growing. */
    seq: number;
    timestamp: string;
    /** Who did it; `null` is Pingo or the contact. */
    actor: WebhookAssigneeDTO;
    source: AccountEventSource;
    data: AccountEventSubjectDTO & AccountEventMessagePayload<T>;
    /** Only in a test. */
    test?: true;
  };
}[Type];

/** A mass operation, told once when nothing more of it comes for a while. Its
 *  events are read with `events_list` and the `batchId`. */
export interface BatchCompletedMessage {
  eventId: string;
  type: "batch.completed";
  /** Of its last event: it waited, so one with a higher `seq` may have come
   *  before it. */
  seq: number;
  timestamp: string;
  actor: WebhookAssigneeDTO;
  source: AccountEventSource;
  data: {
    batchId: string;
    /** How many of each event this webhook hears. */
    counts: Partial<Record<AccountEventType, number>>;
  };
}

const ID = {
  contact: "3f0c2a5e-0000-4000-8000-000000000001",
  deal: "3f0c2a5e-0000-4000-8000-000000000002",
  pipeline: "3f0c2a5e-0000-4000-8000-000000000003",
  stage: "3f0c2a5e-0000-4000-8000-000000000004",
  nextStage: "3f0c2a5e-0000-4000-8000-000000000005",
  chat: "3f0c2a5e-0000-4000-8000-000000000006",
  tag: "3f0c2a5e-0000-4000-8000-000000000007",
  field: "3f0c2a5e-0000-4000-8000-000000000008",
  agent: "3f0c2a5e-0000-4000-8000-000000000009",
  user: "3f0c2a5e-0000-4000-8000-00000000000a",
  action: "3f0c2a5e-0000-4000-8000-00000000000b",
  event: "3f0c2a5e-0000-4000-8000-00000000000c",
  other: "3f0c2a5e-0000-4000-8000-00000000000d",
  device: "3f0c2a5e-0000-4000-8000-00000000000e",
  message: "3f0c2a5e-0000-4000-8000-00000000000f",
  webhook: "3f0c2a5e-0000-4000-8000-000000000010",
  campaign: "3f0c2a5e-0000-4000-8000-000000000011",
  recipient: "3f0c2a5e-0000-4000-8000-000000000012",
} as const;

const USER = { type: "user", id: ID.user } as const;
const AGENT = { type: "agent", id: ID.agent, name: "SDR" } as const;
const TAGS = { tags: [{ id: ID.tag, label: "VIP" }] };

const CHAT = {
  chatId: ID.chat,
  channel: "WHATSAPP",
  deviceId: ID.device,
  isGroup: false,
} as const;
const RECEIVED = {
  ...CHAT,
  messageId: ID.message,
  messageType: "text",
  by: "contact",
} as const;
const SCHEDULED = {
  ...CHAT,
  scheduledMessageId: ID.other,
  scheduledAt: "2026-12-25T14:03:00.000Z",
  author: AGENT,
} as const;
const EMAIL = {
  recipientId: ID.recipient,
  campaignName: "Novidades de dezembro",
} as const;
const SENT = { ...RECEIVED, by: "user" } as const;

const SAMPLES: {
  [Type in AccountEventType]: AccountEventMessagePayload<Type>;
} = {
  "contact.created": { source: "MANUAL" },
  "contact.updated": { fields: ["name", "email"] },
  "contact.tagged": TAGS,
  "contact.untagged": TAGS,
  "contact.merged": { fromContactId: ID.other },
  "contact.deleted": {},
  "deal.created": {
    pipelineId: ID.pipeline,
    pipelineName: "Vendas",
    stageId: ID.stage,
    stageName: "Contato",
  },
  "deal.updated": { valueCents: { from: null, to: 150000 } },
  "deal.tagged": TAGS,
  "deal.untagged": TAGS,
  "deal.stage_moved": {
    fromStageId: ID.stage,
    fromStageName: "Contato",
    toStageId: ID.nextStage,
    toStageName: "Proposta",
  },
  "deal.won": {},
  "deal.lost": { reason: "Preço" },
  "deal.reopened": { stageId: ID.stage, stageName: "Contato" },
  "deal.assigned": { to: AGENT, from: USER, taken: false },
  "deal.removed": { pipelineName: "Vendas", stageName: "Contato" },
  "deal.stalled": {
    stageId: ID.stage,
    stageName: "Contato",
    stageEnteredAt: "2026-01-01T12:00:00.000Z",
    stalledDays: 7,
  },
  "deal.note_added": { noteId: ID.other },
  "lead.received": {
    webhookId: ID.webhook,
    webhookName: "Formulário do site",
    contact: "created",
    deal: "created",
    assignment: "assigned",
  },
  "chat.started": { ...CHAT, by: "contact" },
  "chat.assigned": { ...CHAT, to: AGENT, from: null, taken: false },
  "chat.updated": { ...CHAT, isGroup: true, fields: ["name"] },
  "chat.deleted": CHAT,
  "chat.message_received": RECEIVED,
  "chat.message_sent": SENT,
  "chat.message_delivered": SENT,
  "chat.message_read": SENT,
  "chat.message_failed": { ...SENT, reason: "expired" },
  "chat.message_edited": RECEIVED,
  "chat.message_deleted": RECEIVED,
  "chat.message_reacted": { ...RECEIVED, removed: false },
  "chats.waiting": {
    channel: "WHATSAPP",
    deviceId: ID.device,
    deviceName: "Comercial",
    reason: "wait_time",
    chats: 3,
    waitingSince: "2026-12-25T13:48:10.000Z",
  },
  "scheduled_message.sent": { ...SCHEDULED, messageId: ID.message },
  "scheduled_message.failed": { ...SCHEDULED, reason: "WINDOW_CLOSED" },
  "scheduled_message.canceled": { ...SCHEDULED, reason: "replied" },
  "email.delivered": EMAIL,
  "email.opened": EMAIL,
  "email.clicked": { ...EMAIL, link: "https://example.com/oferta" },
  "email.bounced": { ...EMAIL, reason: "permanent" },
  "email.complained": EMAIL,
  "email.unsubscribed": EMAIL,
  "email_campaign.started": {
    campaignName: EMAIL.campaignName,
    resumed: false,
  },
  "email_campaign.paused": {
    campaignName: EMAIL.campaignName,
    reason: "connection_paused",
  },
  "email_campaign.completed": { campaignName: EMAIL.campaignName },
  "action.requested": { kind: "send_message" },
  "action.decided": {
    kind: "send_message",
    outcome: "approved",
    via: "dashboard",
    adjust: false,
  },
  "action.failed": { kind: "send_message" },
  "handoff.opened": {},
  "handoff.assumed": { via: "dashboard" },
  "handoff.closed": {},
};

/** The example of a mass operation, for the catalogue. */
export const SAMPLE_BATCH_COMPLETED: BatchCompletedMessage = {
  eventId: `${ID.other}:1284`,
  type: "batch.completed",
  seq: 1284,
  timestamp: "2026-12-25T14:03:10.000Z",
  actor: USER,
  source: "import",
  data: { batchId: ID.other, counts: { "contact.created": 480 } },
};

const isAbout = (type: AccountEventType, subject: string): boolean =>
  type.startsWith(`${subject}.`);

/** An event of this type as a webhook gets it, made up: the example of the
 *  catalogue and what "Testar" sends. */
export function sampleAccountEvent(
  type: AccountEventType,
  timestamp = "2026-12-25T14:03:10.000Z",
): AccountEventMessage {
  const isDeal = isAbout(type, "deal");
  const isChat = isAbout(type, "chat");
  const isScheduled = isAbout(type, "scheduled_message");
  const isEmail = isAbout(type, "email");
  const isCampaign = isAbout(type, "email_campaign");
  const byAgent = type === "action.requested" || type === "action.failed";
  // Of the channel, except for what was sent.
  const byNobody =
    type === "chat.started" ||
    type === "chat.updated" ||
    type === "chats.waiting" ||
    isScheduled ||
    isEmail ||
    (isCampaign && type !== "email_campaign.started") ||
    (isMessageEvent(type) && type !== "chat.message_sent");
  const aiActionId =
    isAbout(type, "action") || isAbout(type, "handoff") || isScheduled
      ? ID.action
      : null;
  return {
    eventId: ID.event,
    type,
    seq: 1284,
    timestamp,
    actor: byNobody
      ? null
      : byAgent || type === "handoff.opened"
        ? { type: "agent", id: ID.agent, key: "sdr", name: "SDR" }
        : USER,
    source: byNobody ? "system" : byAgent ? "mcp" : "dashboard",
    data: {
      // A group has no contact.
      contactId:
        type === "chat.updated" || type === "chats.waiting" || isCampaign
          ? null
          : ID.contact,
      dealId: isDeal ? ID.deal : null,
      pipelineId: isDeal ? ID.pipeline : null,
      chatId: isChat || aiActionId ? ID.chat : null,
      campaignId: isEmail || isCampaign ? ID.campaign : null,
      assignee:
        type === "deal.assigned" ||
        type === "chat.assigned" ||
        type === "chats.waiting" ||
        isScheduled
          ? { type: "agent", id: ID.agent, key: "sdr", name: "SDR" }
          : null,
      aiActionId,
      batchId: null,
      ...SAMPLES[type],
    },
  } as AccountEventMessage;
}

/** Admin-only operational metadata. No bodies, secrets or target addresses. */
export interface EventOperationsFilter {
  view: "queue" | "history" | "events" | "works" | "inbox" | "changes";
  state?: string;
  destinationId?: string;
  eventType?: string;
  httpCode?: number;
  eventId?: string;
  before?: string;
  beforeId?: string;
}

export interface EventOperationRow {
  id: string;
  eventId: string;
  eventType: string | null;
  destination: string;
  destinationId: string;
  deliveryId: string | null;
  blockedBy: string | null;
  state: string;
  cycle: number | null;
  attempt: number | null;
  httpCode: number | null;
  error: string | null;
  at: string;
  finishedAt: string | null;
  nextAt: string | null;
  confirmedAt: string | null;
}

export interface EventOperations {
  observedAt: string;
  counts: {
    unpublished: number;
    overdueBatches: number;
    deviceLag: number;
    pending: number;
    ready: number;
    sending: number;
    overdue: number;
    scheduled: number;
    retry: number;
    blocked: number;
    suspended: number;
    accepted24h: number;
    failed24h: number;
    interrupted24h: number;
    quarantined24h: number;
    waitingInput: number;
    inboxFailures24h: number;
    awaitingConfirmation: number;
    confirmed24h: number;
  };
  oldestPendingAt: string | null;
  items: EventOperationRow[];
  hasMore: boolean;
}
