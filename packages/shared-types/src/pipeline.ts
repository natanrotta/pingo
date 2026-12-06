// ------------------------------------------------------------------
// Pipeline — groups of origins (pipelines), their stages and the deals
// that put a contact in one of them.
// ------------------------------------------------------------------

import type { TagColor } from "./contacts.js";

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
  createdAt: string;
  updatedAt: string;
}
