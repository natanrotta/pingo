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

export const MAX_DEAL_LOST_REASON_LENGTH = 120;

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
