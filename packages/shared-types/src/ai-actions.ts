// ------------------------------------------------------------------
// Ações da IA — agents, their policy and the catalog of actions.
// ------------------------------------------------------------------

import type {
  AgentHears,
  AgentQueuePauseDTO,
  AgentReachDTO,
  AgentWorkDTO,
} from "./agent-queue.js";

/** What an agent's policy says about one action. */
export const AI_ACTION_MODES = ["direct", "approval", "blocked"] as const;

export type AiActionMode = (typeof AI_ACTION_MODES)[number];

export const AI_ACTION_GROUPS = [
  "conversations",
  "contacts",
  "deals",
  "email",
  "channels",
] as const;

export type AiActionGroup = (typeof AI_ACTION_GROUPS)[number];

export interface AiActionKindDefinition {
  key: string;
  group: AiActionGroup;
  /** What a new agent starts with. */
  defaultMode: AiActionMode;
  /** False: the action can never run without an approval. */
  directAllowed: boolean;
  /** The MCP tools that perform it. */
  tools: readonly string[];
}

const kind = <Key extends string>(
  key: Key,
  group: AiActionGroup,
  defaultMode: AiActionMode,
  tools: readonly string[],
  directAllowed = true,
) => ({ key, group, defaultMode, directAllowed, tools }) as const;

/**
 * Every write an agent can ask for, in the order the policy screen shows it.
 * The label and the description of each one are i18n keys of the two apps.
 */
export const AI_ACTION_KINDS = [
  kind("send_message", "conversations", "direct", ["messages_send"]),
  kind("schedule_message", "conversations", "direct", [
    "messages_schedule",
    "scheduled_messages_update",
  ]),
  kind("react", "conversations", "direct", ["messages_send"]),
  kind("send_wa_template", "conversations", "approval", ["messages_send"]),
  kind("delete_message", "conversations", "approval", ["messages_delete"]),
  kind("chat_owner", "conversations", "direct", ["chats_handoff"]),
  kind("start_chat", "conversations", "approval", ["chats_start"]),
  kind("send_group_message", "conversations", "direct", [
    "messages_send",
    "messages_schedule",
    "scheduled_messages_update",
  ]),
  kind("instagram_reply", "conversations", "direct", ["instagram_reply"]),
  kind("mark_read", "conversations", "direct", ["chats_mark_read"]),
  kind("dismiss_waiting", "conversations", "direct", ["chats_dismiss"]),

  kind("create_field_template", "contacts", "approval", [
    "custom_field_templates_create",
  ]),
  kind("link_contact_template", "contacts", "approval", [
    "contacts_link_template",
  ]),
  kind("fill_contact_fields", "contacts", "direct", ["contacts_set_fields"]),
  kind("create_contact", "contacts", "direct", ["contacts_create"]),
  kind("edit_contact", "contacts", "direct", ["contacts_update"]),
  kind("import_contacts", "contacts", "approval", ["contacts_import"]),
  kind("apply_tag", "contacts", "direct", ["contacts_tag", "contacts_untag"]),
  kind("manage_tags", "contacts", "approval", [
    "tags_create",
    "tags_update",
    "tags_delete",
  ]),
  kind("delete_contacts", "contacts", "approval", ["contacts_delete"], false),

  kind("link_deal_template", "deals", "approval", ["deals_link_template"]),
  kind("fill_deal_fields", "deals", "direct", ["deals_set_fields"]),
  kind("create_deal", "deals", "direct", ["deals_create"]),
  kind("claim_deal", "deals", "direct", ["deals_claim"]),
  kind("import_deals", "deals", "approval", ["deals_import"]),
  kind("move_deal", "deals", "direct", ["deals_move"]),
  kind("win_deal", "deals", "direct", ["deals_set_status"]),
  kind("lose_deal", "deals", "approval", ["deals_set_status"]),
  kind("reopen_deal", "deals", "direct", ["deals_set_status"]),
  kind("remove_deal", "deals", "approval", ["deals_delete"]),
  kind("deal_owner", "deals", "direct", ["deals_assign"]),
  kind("edit_deal", "deals", "direct", ["deals_update"]),
  kind("deal_note", "deals", "direct", ["deals_notes_add"]),
  kind("edit_stages", "deals", "approval", ["pipelines_save_stages"]),
  kind("create_pipe", "deals", "approval", [
    "pipelines_create",
    "pipeline_groups_create",
  ]),

  kind("create_campaign", "email", "direct", ["email_campaigns_create"]),
  kind("send_campaign", "email", "approval", [
    "email_campaigns_start",
    "email_campaigns_schedule",
  ]),
  kind("pause_campaign", "email", "direct", [
    "email_campaigns_pause",
    "email_campaigns_resume",
  ]),
  kind("cancel_campaign", "email", "approval", ["email_campaigns_cancel"]),
  kind("send_test", "email", "direct", ["email_templates_send_test"]),
  kind("create_template", "email", "approval", [
    "email_templates_create",
    "email_templates_update",
  ]),
  kind("delete_template", "email", "approval", ["email_templates_delete"]),

  kind("sync_wa_templates", "channels", "direct", ["templates_sync"]),
  kind(
    "disconnect_device",
    "channels",
    "approval",
    ["devices_disconnect"],
    false,
  ),
  kind("webhooks", "channels", "approval", ["devices_update_webhooks"], false),
] as const satisfies readonly AiActionKindDefinition[];

export type AiActionKind = (typeof AI_ACTION_KINDS)[number]["key"];

export const AI_ACTION_KIND_KEYS = AI_ACTION_KINDS.map(({ key }) => key) as [
  AiActionKind,
  ...AiActionKind[],
];

export type AgentPolicy = Record<AiActionKind, AiActionMode>;

/** The policy of a new agent, and what fills a key an agent does not set. */
export const DEFAULT_AGENT_POLICY: AgentPolicy = Object.fromEntries(
  AI_ACTION_KINDS.map(({ key, defaultMode }) => [key, defaultMode]),
) as AgentPolicy;

export const aiActionKind = (key: AiActionKind): AiActionKindDefinition =>
  AI_ACTION_KINDS.find((item) => item.key === key) as AiActionKindDefinition;

/** The nine colours of an agent's avatar, by index. */
export const AGENT_COLOR_COUNT = 9;

/** The agent's id in the URL of its MCP connection. */
export const AGENT_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;

export const MAX_AGENTS_PER_ACCOUNT = 50;

export const AGENT_SOURCES = ["mcp", "dashboard"] as const;

export type AgentSource = (typeof AGENT_SOURCES)[number];

/** `GET /ai/agents` item. */
export interface AgentDTO {
  id: string;
  /** Goes in the URL of the agent's MCP connection: `/api/mcp/a/<key>`. */
  key: string;
  name: string;
  color: number;
  active: boolean;
  source: AgentSource;
  /** Complete: every action of the catalog has a mode. */
  policy: AgentPolicy;
  /** Where its works go; the secret is never read back. With none, it takes
   *  them itself (`work_next`). */
  responseWebhookUrl: string | null;
  /** Complete: what wakes it, by type of event. */
  hears: AgentHears;
  reach: AgentReachDTO;
  /** While paused, nothing wakes it. */
  queuePaused: AgentQueuePauseDTO | null;
  /** A work ends when the agent says so (`work_done`), not when it is
   *  accepted. */
  confirmsDone: boolean;
  createdAt: string;
  /** What it did and what it holds now. */
  stats: AgentStatsDTO;
}

export interface AgentStatsDTO {
  /** Every action in its history. */
  actions: number;
  /** Approvals and handoffs that wait for the user. */
  pending: number;
  /** Chats and deals it is the assignee of. */
  attending: number;
}

/** `POST /ai/agents` body. */
export interface CreateAgentRequestDTO {
  name: string;
  color: number;
  active?: boolean;
  policy?: Partial<AgentPolicy>;
  responseWebhookUrl?: string | null;
  hears?: Partial<AgentHears>;
  reach?: AgentReachDTO;
  confirmsDone?: boolean;
}

/** `PATCH /ai/agents/:id` body. `queuePaused: true`, like turning the agent
 *  off, discards what it was not given yet. */
export interface UpdateAgentRequestDTO {
  name?: string;
  color?: number;
  active?: boolean;
  policy?: Partial<AgentPolicy>;
  responseWebhookUrl?: string | null;
  hears?: Partial<AgentHears>;
  reach?: AgentReachDTO;
  queuePaused?: boolean;
  confirmsDone?: boolean;
}

/** The answer of a create or an update. `responseWebhookSecret` is present
 *  only when this call generated it: the one time it is shown. */
export interface AgentSavedResponseDTO {
  agent: AgentDTO;
  responseWebhookSecret?: string;
}

/** Which agents a token may connect as. */
export const API_TOKEN_AGENT_ACCESS = ["all", "selected"] as const;

export type ApiTokenAgentAccess = (typeof API_TOKEN_AGENT_ACCESS)[number];

// ------------------------------------------------------------------
// The actions: everything an agent did or asked for.
// ------------------------------------------------------------------

/** How an action came to be: run at once, waiting for a yes, or a handoff. */
export const AI_ACTION_RUN_MODES = ["direct", "approval", "handoff"] as const;

export type AiActionRunMode = (typeof AI_ACTION_RUN_MODES)[number];

/**
 * `approved` was said yes to and is about to run, `executing` runs: neither
 * says it was done. `unconfirmed` stopped midway, and a person says whether it
 * was done. `refused` with a `decisionReason` asks the agent to change it.
 */
export const AI_ACTION_STATUSES = [
  "executed",
  "pending",
  "approved",
  "executing",
  "unconfirmed",
  "refused",
  "expired",
  "cancelled",
  "failed",
  "blocked",
  "handoff_open",
  "handoff_assumed",
  "handoff_closed",
] as const;

export type AiActionStatus = (typeof AI_ACTION_STATUSES)[number];

/** What waits for the user: an approval, a handoff, or a word on whether an
 *  action that stopped midway was done. */
export const AI_ACTION_PENDING_STATUSES = [
  "pending",
  "handoff_open",
  "unconfirmed",
] as const satisfies readonly AiActionStatus[];

/** Approved and not done yet: it changes by itself. */
export const AI_ACTION_RUNNING_STATUSES = [
  "approved",
  "executing",
] as const satisfies readonly AiActionStatus[];

export const isAiActionRunning = (status: AiActionStatus): boolean =>
  (AI_ACTION_RUNNING_STATUSES as readonly AiActionStatus[]).includes(status);

/** What Pendentes lists: what waits for the user, and what they just
 *  approved. */
export const AI_ACTION_OPEN_STATUSES: readonly AiActionStatus[] = [
  ...AI_ACTION_PENDING_STATUSES,
  ...AI_ACTION_RUNNING_STATUSES,
];

/** A request nobody answered in this long expires. */
export const AI_ACTION_VALID_HOURS = 72;

export const MAX_AI_ACTION_DECISION_REASON = 500;

export const AI_ACTION_VIAS = ["dashboard", "whatsapp"] as const;

export type AiActionVia = (typeof AI_ACTION_VIAS)[number];

/** A handoff is not in the policy: an agent can always pass its work on. */
export const AI_ACTION_HANDOFF_KIND = "handoff";

export type AiActionKindOrHandoff = AiActionKind | typeof AI_ACTION_HANDOFF_KIND;

export const AI_ACTION_TARGET_TYPES = [
  "chat",
  "deal",
  "contact",
  "campaign",
  "template",
  "pipeline",
  "device",
  "tag",
] as const;

export type AiActionTargetType = (typeof AI_ACTION_TARGET_TYPES)[number];

/** The blocks of an action's body: what the modal draws under the title. */
export type AiActionBlock =
  | { type: "text"; text: string }
  | { type: "fields"; items: { label: string; value: string }[] }
  | { type: "message"; text: string }
  | { type: "list"; items: string[] };

export interface AiActionBodyDTO {
  version: 1;
  blocks: AiActionBlock[];
}

export const AI_ACTION_EVENT_TYPES = [
  "requested",
  "notice_sent",
  "notice_failed",
  "decided",
  "executed",
  "failed",
  "webhook_sent",
  "webhook_failed",
  "assumed",
  /** A handoff a person gave back to the agent. */
  "closed",
  "expired",
  /** By the agent, or with it (turned off, deleted). */
  "cancelled",
  /** Its process ended midway. */
  "interrupted",
  /** What a person said of an interrupted one: it was done, or run it again. */
  "confirmed",
  "retried",
  /** What became of the message it scheduled. */
  "message_sent",
  "message_failed",
  "message_canceled",
] as const;

export type AiActionEventType = (typeof AI_ACTION_EVENT_TYPES)[number];

export interface AiActionEventDTO {
  id: string;
  type: AiActionEventType;
  detail: Record<string, unknown> | null;
  /** The person who did it, when it was one. */
  by: { id: string; name: string } | null;
  createdAt: string;
}

/** A line of Pendentes or of Histórico. */
export interface AiActionDTO {
  id: string;
  /** Kept after the agent is deleted. */
  agent: { id: string; key: string; name: string; color: number };
  kind: AiActionKindOrHandoff;
  mode: AiActionRunMode;
  status: AiActionStatus;
  /** Written by the server from the frozen arguments, in the account's language. */
  title: string;
  summary: string | null;
  /** Why the agent asked, in its words. */
  reason: string | null;
  target: { type: AiActionTargetType; label: string } | null;
  chatId: string | null;
  dealId: string | null;
  contactId: string | null;
  campaignId: string | null;
  pipelineId: string | null;
  /** Why it failed or was refused by the server. */
  error: string | null;
  decidedVia: AiActionVia | null;
  decidedBy: { id: string; name: string } | null;
  decidedAt: string | null;
  /** What the agent has to change to ask again, of a refusal that says so:
   *  the chat or the deal stayed with it. */
  decisionReason: string | null;
  /** Until when it can be answered, while it waits for an approval. */
  expiresAt: string | null;
  /** What a WhatsApp notice quotes. */
  code: string;
  /** The work of the agent's queue it answers, when the agent said so. */
  workId: string | null;
  createdAt: string;
}

export type AiActionWorkDTO = Pick<
  AgentWorkDTO,
  "id" | "subject" | "events" | "eventTypes" | "eventCount"
>;

/** `GET /ai/actions/:id` 200: the line, its body and what happened to it. */
export interface AiActionDetailDTO extends AiActionDTO {
  body: AiActionBodyDTO | null;
  events: AiActionEventDTO[];
  /** What woke the agent: the work it answers. Only in this read, and only
   *  what the reader's modules show. */
  work?: AiActionWorkDTO | null;
  /** "Se você aprovar: …": what a yes does, written by Pingo for the kind of
   *  action. Only while it waits for an approval. */
  approvalEffect: string | null;
}

export const AI_ACTION_LIST_TABS = ["pending", "history"] as const;

export type AiActionListTab = (typeof AI_ACTION_LIST_TABS)[number];

/** `POST /ai/actions/:id/adjust` body: the no that leaves the work with the
 *  agent. */
export interface AdjustAiActionRequestDTO {
  reason: string;
}

/** `POST /ai/actions/list` body. `pending` is what waits for the user, and
 *  what they approved and is not done yet; the history is everything else, the
 *  newest first. */
export interface ListAiActionsRequestDTO {
  tab: AiActionListTab;
  agentIds?: string[];
  statuses?: AiActionStatus[];
  kinds?: AiActionKindOrHandoff[];
  /** What the action is about: a chat, a deal, a campaign… */
  targetTypes?: AiActionTargetType[];
  contactId?: string;
  pipelineId?: string;
  /** The requests about one chat, or one deal. */
  chatId?: string;
  dealId?: string;
  /** A piece of the title, the summary or the target. */
  search?: string;
  /** ISO 8601 instants: from `from` on, and before `to`. */
  from?: string;
  to?: string;
  cursor?: string;
  limit?: number;
}

export interface AiActionListDTO {
  items: AiActionDTO[];
  nextCursor: string | null;
}

/** `GET /ai/summary` 200: the badge of the menu and of the Pendentes tab. */
export interface AiActionsSummaryDTO {
  pending: number;
}
