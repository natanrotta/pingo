import {
  MAX_CUSTOM_STAGES,
  type TagColor,
} from "@pingo/shared-types";
import type {
  PipelineStageWithCount,
  SaveStageInput,
} from "@/modules/pipeline/domain/entities/Pipeline";

/** A stage between Base and Concluído while the editor is open: `key` names
 *  it in the list, `id` only when it is saved already. */
export interface DraftStage {
  key: string;
  id?: string;
  name: string;
  color: TagColor;
  dealCount: number;
}

let nextKey = 0;
const newKey = (): string => `new-${++nextKey}`;

/** The stages the editor starts from: the ones between Base and Concluído. */
export function draftFrom(stages: PipelineStageWithCount[]): DraftStage[] {
  return stages
    .filter((stage) => stage.kind === "CUSTOM")
    .map(({ id, name, color, dealCount }) => ({ key: id, id, name, color, dealCount }));
}

export const canAddStage = (draft: DraftStage[]): boolean =>
  draft.length < MAX_CUSTOM_STAGES;

/** A new stage right after `index` (-1: right after Base). */
export function addStageAfter(
  draft: DraftStage[],
  index: number,
  stage: { name: string; color: TagColor },
): DraftStage[] {
  if (!canAddStage(draft)) return draft;
  const next = [...draft];
  next.splice(index + 1, 0, { key: newKey(), ...stage, dealCount: 0 });
  return next;
}

/** One step left (-1) or right (1); never past Base or Concluído. */
export function moveStage(draft: DraftStage[], index: number, step: -1 | 1): DraftStage[] {
  const target = index + step;
  if (target < 0 || target >= draft.length) return draft;
  const next = [...draft];
  [next[index], next[target]] = [next[target] as DraftStage, next[index] as DraftStage];
  return next;
}

export const removeStage = (draft: DraftStage[], key: string): DraftStage[] =>
  draft.filter((stage) => stage.key !== key);

export const updateStage = (
  draft: DraftStage[],
  key: string,
  change: Partial<Pick<DraftStage, "name" | "color">>,
): DraftStage[] =>
  draft.map((stage) => (stage.key === key ? { ...stage, ...change } : stage));

/** Every stage has a name. */
export const isDraftValid = (draft: DraftStage[]): boolean =>
  draft.every((stage) => stage.name.trim().length > 0);

/** The body of the save. */
export const toSaveInput = (draft: DraftStage[]): SaveStageInput[] =>
  draft.map(({ id, name, color }) => ({
    ...(id ? { id } : {}),
    name: name.trim(),
    color,
  }));
