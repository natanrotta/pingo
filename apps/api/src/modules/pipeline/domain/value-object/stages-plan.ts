import { MAX_CUSTOM_STAGES, type TagColor } from "@pingo/shared-types";
import { InternalError, ValidationError } from "@shared/error";
import type { PipelineStage } from "../entity/pipeline-stage.entity";
import { pipelineStageNotFound } from "./pipeline-errors";

/** A stage between Base and Concluído as the editor sends it; no id is a new
 *  one. */
export interface WantedStage {
  id?: string;
  name: string;
  color: TagColor;
}

/** What saving the stages does, every position already decided: Base keeps
 *  0, the stages follow in the order sent and Concluído goes last. */
export interface StagesPlan {
  entryId: string;
  exit: { id: string; position: number };
  kept: { id: string; name: string; color: TagColor; position: number }[];
  created: { name: string; color: TagColor; position: number }[];
  /** In board order: their deals go to Base in this order. */
  removed: string[];
}

/** Checks the list against the pipeline's stages as they are now (read under
 *  the lock that saves them) and plans the save. */
export function planStages(
  current: PipelineStage[],
  wanted: WantedStage[],
): StagesPlan {
  if (wanted.length > MAX_CUSTOM_STAGES) {
    throw new ValidationError(`At most ${MAX_CUSTOM_STAGES} stages`);
  }
  const entry = current.find((stage) => stage.kind === "ENTRY");
  const exit = current.find((stage) => stage.kind === "EXIT");
  if (!entry || !exit)
    throw new InternalError("A pipeline without Base or Concluído");
  const byId = new Map(current.map((stage) => [stage.id, stage]));
  const seen = new Set<string>();
  const kept: StagesPlan["kept"] = [];
  const created: StagesPlan["created"] = [];
  wanted.forEach((stage, index) => {
    const position = index + 1;
    if (stage.id === undefined) {
      created.push({ name: stage.name, color: stage.color, position });
      return;
    }
    const existing = byId.get(stage.id);
    if (!existing || seen.has(stage.id)) throw pipelineStageNotFound();
    existing.assertEditable();
    seen.add(stage.id);
    kept.push({ id: stage.id, name: stage.name, color: stage.color, position });
  });
  const removed = current
    .filter((stage) => !stage.isFixed && !seen.has(stage.id))
    .sort((a, b) => a.position - b.position)
    .map((stage) => stage.id);
  return {
    entryId: entry.id,
    exit: { id: exit.id, position: wanted.length + 1 },
    kept,
    created,
    removed,
  };
}
