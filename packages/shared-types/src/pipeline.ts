// ------------------------------------------------------------------
// Pipeline — groups of origins (pipelines), their stages and the deals
// that put a contact in one of them.
// ------------------------------------------------------------------

import type { NewRecordCustomFieldsDTO } from "./custom-fields.js";
import type { AssigneeDTO, AssigneeFilter } from "./assignee.js";
import type { AvatarRef } from "./avatars.js";
import type { TagColor, TagDTO, TagMatch } from "./contacts.js";
import type { DeviceType } from "./devices.js";

/** ENTRY is Base (fixed, first), EXIT is Concluído (fixed, last). */
export const PIPELINE_STAGE_KINDS = ["ENTRY", "CUSTOM", "EXIT"] as const;

export type PipelineStageKind = (typeof PIPELINE_STAGE_KINDS)[number];

/** OPEN deals are never in the EXIT stage; WON and LOST always are. */
export const DEAL_STATUSES = ["OPEN", "WON", "LOST"] as const;

export type DealStatus = (typeof DEAL_STATUSES)[number];

/** Manual order, or by the time in the stage (longest or shortest first). */
export const DEAL_SORTS = ["manual", "longestInStage", "shortestInStage"] as const;

export type DealSort = (typeof DEAL_SORTS)[number];

/** The emojis a group can have. The database keeps the character, so one is
 *  never taken out of this list. */
export const PIPELINE_EMOJIS = [
  "🗂️", "🚀", "🏆", "🎯", "💼", "🤝", "📣", "📈", "💡", "⭐", "🔥", "💎",
  "🏥", "🩺", "🦷", "💊", "🧠", "❤️", "🌱", "🎓", "📅", "📞", "✉️", "💬",
  "🌐", "📱", "🛒", "🎁", "🏷️", "🧩", "⚡", "🔔", "🏢", "🏠", "✈️", "🎪",
] as const;

export type PipelineEmoji = (typeof PIPELINE_EMOJIS)[number];

/** Base and Concluído included. */
export const MAX_STAGES_PER_PIPELINE = 20;

/** The stages between Base and Concluído. */
export const MAX_CUSTOM_STAGES = MAX_STAGES_PER_PIPELINE - 2;

export const MAX_STAGE_NAME_LENGTH = 30;

export const MAX_DEAL_LOST_REASON_LENGTH = 120;

/** Deals in one page of a column. */
export const DEAL_PAGE_SIZE = 30;

/** A deal's value, in cents (R$ 99.999.999.999,99 at most). */
export const MAX_DEAL_VALUE_CENTS = 9_999_999_999_999;

/** A deal's description: rich text as HTML, this many characters at most. */
export const MAX_DEAL_DESCRIPTION_LENGTH = 20_000;

/** The most tags a deal has of its own. */
export const MAX_DEAL_TAGS = 50;

/** A group's or a pipeline's name. */
export const MAX_PIPELINE_NAME_LENGTH = 60;

export interface PipelineGroupDTO {
  id: string;
  name: string;
  color: TagColor;
  emoji: string;
  isDefault: boolean;
  position: number;
}

export interface PipelineDTO {
  id: string;
  groupId: string;
  name: string;
  position: number;
}

/** A pipeline in the selector: how many deals and stages it has. */
export interface PipelineSummaryDTO extends PipelineDTO {
  dealCount: number;
  stageCount: number;
}

/** `GET /pipeline/groups`: the groups by position, the default first, each
 *  with its pipelines. */
export interface PipelineGroupWithPipelinesDTO extends PipelineGroupDTO {
  pipelines: PipelineSummaryDTO[];
}

/** `GET /pipeline/pipelines/:id`: an origin with its group and its stages,
 *  Base first and Concluído last, each with how many deals it holds. */
export interface PipelineDetailDTO {
  pipeline: PipelineDTO;
  group: PipelineGroupDTO;
  stages: PipelineStageWithCountDTO[];
}

/** A stage on the board or in the editor: deleting one with deals sends
 *  them to Base. */
export interface PipelineStageWithCountDTO extends PipelineStageDTO {
  dealCount: number;
}

/** One stage between Base and Concluído, as the editor saves it: with an id,
 *  a stage that exists; without one, a new stage. */
export interface SaveStageInputDTO {
  id?: string;
  name: string;
  color: TagColor;
}

/** `PUT /pipeline/pipelines/:id/stages` body: every stage between Base and
 *  Concluído, in order. A stage left out is deleted and its deals go to the
 *  end of Base. Answers the `PipelineDetailDTO`. */
export interface SavePipelineStagesRequestDTO {
  stages: SaveStageInputDTO[];
}

/** `POST /pipeline/groups` body. */
export interface CreatePipelineGroupRequestDTO {
  name: string;
  color: TagColor;
  emoji: PipelineEmoji;
}

/** `PATCH /pipeline/groups/:id` body. */
export interface UpdatePipelineGroupRequestDTO {
  name?: string;
  color?: TagColor;
  emoji?: PipelineEmoji;
}

/** `POST /pipeline/pipelines` body: with no group, the default one. */
export interface CreatePipelineRequestDTO {
  name: string;
  groupId?: string;
}

/** `PATCH /pipeline/pipelines/:id` body: a new name, another group, or both. */
export interface UpdatePipelineRequestDTO {
  name?: string;
  groupId?: string;
}

export interface PipelineStageDTO {
  id: string;
  pipelineId: string;
  name: string;
  color: TagColor;
  kind: PipelineStageKind;
  position: number;
}

export interface DealDTO {
  id: string;
  pipelineId: string;
  stageId: string;
  contactId: string;
  status: DealStatus;
  /** Orders the deals of a stage, compared byte by byte. */
  position: string;
  stageEnteredAt: string;
  lostReason: string | null;
  closedAt: string | null;
  /** The deal's own tags; the contact's stay on the contact. */
  tagIds: string[];
  /** Who owns it; `null` is nobody. */
  assignee: AssigneeDTO | null;
  createdAt: string;
  updatedAt: string;
}

/** The filter of the board: the same for every column and for the counts.
 *  `search` looks in the contact's name, e-mail and phone; `tagIds` takes a
 *  deal with any of them, on the contact or on the deal; no `statuses` (or
 *  an empty list) is every status. */
export interface DealFilterDTO {
  search?: string;
  tagIds?: string[];
  statuses?: DealStatus[];
  /** Only the deals of the user, of one agent, or with nobody. */
  assignee?: AssigneeFilter;
}

/** `POST /pipeline/pipelines/:id/board` 200: the deals that match, per stage
 *  and per status. */
export interface PipelineBoardDTO {
  stages: { stageId: string; count: number }[];
  total: number;
  open: number;
  won: number;
  lost: number;
}

/** `POST /pipeline/pipelines/:id/deals/list` body: one page of one column. */
export interface ListDealsRequestDTO extends DealFilterDTO {
  stageId: string;
  sort?: DealSort;
  /** `nextCursor` of the previous page, of the same order. */
  cursor?: string;
  limit?: number;
}

/** The contact of a deal, as the card shows it. */
export interface DealContactDTO {
  id: string;
  name: string;
  email: string | null;
  /** `+5548991023381`. */
  phone: string | null;
  /** The contact's illustration, shown in place of the initials. */
  avatarRef: AvatarRef;
}

/** A deal on the board and in the drawer. */
export interface DealCardDTO {
  id: string;
  pipelineId: string;
  stageId: string;
  status: DealStatus;
  stageEnteredAt: string;
  lostReason: string | null;
  closedAt: string | null;
  /** What the deal is worth, in cents; `null` when not told. */
  valueCents: number | null;
  /** Rich text as HTML (paragraphs, bold, italic, lists, links); `null` when
   *  empty. */
  description: string | null;
  contact: DealContactDTO;
  /** The contact's tags: read only here. */
  contactTags: TagDTO[];
  /** The deal's own tags. */
  dealTags: TagDTO[];
  /** Who it is with; `null` is nobody. */
  assignee: AssigneeDTO | null;
  createdAt: string;
}

/** A deal of a contact, with the names of where it is.
 *  `GET /pipeline/contacts/:id/deals` 200 is a list of them, the newest
 *  first. */
export const CONTACT_DEAL_PAGE_SIZE = 20;

export interface ContactDealPageDTO {
  deals: ContactDealDTO[];
  nextCursor: string | null;
}

export interface ContactDealDTO {
  id: string;
  groupName: string;
  pipelineId: string;
  pipelineName: string;
  stageId: string;
  stageName: string;
  stageColor: TagColor;
  status: DealStatus;
  /** Since when it is in its stage. */
  stageEnteredAt: string;
  assignee: AssigneeDTO | null;
  createdAt: string;
}

/** `POST /pipeline/pipelines/:id/deals/list` 200. */
export interface DealPageDTO {
  deals: DealCardDTO[];
  nextCursor: string | null;
}

/** `POST /pipeline/pipelines/:id/deals` body: a deal for a contact, at the
 *  top of `stageId` (never Concluído). Won or lost, it goes to the top of
 *  Concluído and reopens in `stageId`. Answers the `DealCardDTO` (201). */
export interface CreateDealRequestDTO {
  contactId: string;
  stageId: string;
  status?: DealStatus;
  /** One of the account's lost reasons (`LostReasonDTO`), only when lost. */
  lostReasonId?: string;
  tagIds?: string[];
  valueCents?: number | null;
  description?: string | null;
  customFields?: NewRecordCustomFieldsDTO;
}

/** `PATCH /pipeline/deals/:id` body: the deal's own fields, at least one;
 *  `null` clears it. Answers the `DealCardDTO`. */
export interface UpdateDealRequestDTO {
  valueCents?: number | null;
  description?: string | null;
}

/** `PATCH /pipeline/deals/:id/status` body. Answers the `DealCardDTO`. */
export interface UpdateDealStatusRequestDTO {
  status: DealStatus;
  /** One of the account's lost reasons, kept only when lost. The deal keeps
   *  its label as it was then. */
  lostReasonId?: string;
}

/** `PATCH /pipeline/deals/:id/move` body: where the card was dropped, as the
 *  client saw it. Never a position: the server reads the neighbours' keys.
 *  `beforeId` is the card above it, `afterId` the one below; none is the top.
 *  Answers the `DealCardDTO`. */
export interface MoveDealRequestDTO {
  stageId: string;
  beforeId?: string;
  afterId?: string;
}

/** `POST /pipeline/pipelines/:id/deals/import` body: contacts of the base
 *  into the origin, each a new open deal at the top of `stageId` (never
 *  Concluído). Picked one by one (up to `MAX_CONTACTS_PER_BATCH`), or every
 *  contact the filter matches (the oldest `MAX_CONTACTS_PER_BATCH`). A contact
 *  already in the origin gets one more deal. */
export type ImportDealsRequestDTO =
  | { stageId: string; contactIds: string[] }
  | {
      stageId: string;
      filter: { search?: string; tagIds?: string[]; tagMatch?: TagMatch };
    };

/** `POST /pipeline/pipelines/:id/deals/import` 200. */
export interface ImportDealsResultDTO {
  /** Deals made: one per live contact of the account the selection reached. */
  created: number;
}


/** `PUT /pipeline/deals/:id/tags` body: the deal's own tags, all of them.
 *  Answers the `DealCardDTO`. */
export interface SetDealTagsRequestDTO {
  tagIds: string[];
}

/** Items of a page of a picker's list (`GET` with `search`, `cursor`,
 *  `limit`): lost reasons, tags. */
export const PICKER_PAGE_SIZE = 20;

/** A reason a deal was lost: an option of the account, picked from a list. */
export interface LostReasonDTO {
  id: string;
  label: string;
}

/** `GET /pipeline/lost-reasons?search&cursor&limit` query: by label (A→Z). */
export interface ListLostReasonsQueryDTO {
  /** A piece of the label, any case. */
  search?: string;
  /** `nextCursor` of the previous page. */
  cursor?: string;
  /** 1–100; `PICKER_PAGE_SIZE` when not given. */
  limit?: number;
}

/** `GET /pipeline/lost-reasons` 200. */
export interface LostReasonPageDTO {
  reasons: LostReasonDTO[];
  nextCursor: string | null;
}

/** `POST /pipeline/lost-reasons` body: a new reason (up to
 *  `MAX_DEAL_LOST_REASON_LENGTH`). One with the same label, any case, is
 *  answered instead of a second one (200; 201 when made). */
export interface CreateLostReasonRequestDTO {
  label: string;
}

/** What can happen to a deal, in its history. */
export const DEAL_EVENT_TYPES = [
  "deal_created",
  "assigned",
  "passed_on",
  "chat_started",
  "stage_moved",
  "won",
  "lost",
  "reopened",
  "action_required",
  "action_resolved",
  "action_failed",
  "removed",
] as const;

export type DealEventType = (typeof DEAL_EVENT_TYPES)[number];

export const CRM_EVENT_SOURCES = [
  "dashboard",
  "mcp",
  "api",
  "import",
  "webhook",
  "system",
] as const;

export type CrmEventSource = (typeof CRM_EVENT_SOURCES)[number];

/**
 * The data of each event, with the names of the moment: nothing is read back
 * to draw a line. An assignee here is who it went to or came from.
 */
export interface DealEventPayloads {
  deal_created: {
    pipelineId: string;
    pipelineName: string;
    stageId: string;
    stageName: string;
  };
  /** Someone took it (`to`), from whoever had it (`from`). */
  assigned: { to: AssigneeDTO; from: AssigneeDTO | null };
  /** Handed on: to another agent, to the user, or to nobody (`to: null`). */
  passed_on: { to: AssigneeDTO | null; from: AssigneeDTO | null };
  chat_started: {
    by: "contact" | "user" | "agent" | "device";
    channel: DeviceType;
    chatId: string;
  };
  stage_moved: {
    fromStageId: string;
    fromStageName: string;
    toStageId: string;
    toStageName: string;
  };
  won: Record<string, never>;
  lost: { reason: string | null };
  reopened: { stageId: string; stageName: string };
  action_required: { kind: string; mode: "approval" | "handoff"; title: string };
  action_resolved: {
    kind: string;
    outcome: "approved" | "refused" | "assumed";
    via: "dashboard" | "whatsapp";
  };
  action_failed: { kind: string; title: string; error: string | null };
  removed: { pipelineName: string; stageName: string };
}

/** One line of a deal's history. The text is written by the dashboard. */
export type DealEventDTO = {
  [Type in DealEventType]: {
    id: string;
    type: Type;
    /** Who did it; `null` is Pingo or the contact. */
    actor: AssigneeDTO | null;
    source: CrmEventSource;
    /** The agent's action it came from: the line opens it. */
    aiActionId: string | null;
    payload: DealEventPayloads[Type];
    occurredAt: string;
  };
}[DealEventType];

/** `GET /deals/:id/history` 200: the newest first. */
export interface DealHistoryDTO {
  events: DealEventDTO[];
}
