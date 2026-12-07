import { describe, expect, it } from "vitest";
import type { PipelineStageWithCount } from "@/modules/pipeline/domain/entities/Pipeline";
import {
  addStageAfter,
  canAddStage,
  draftFrom,
  isDraftValid,
  moveStage,
  removeStage,
  toSaveInput,
  updateStage,
} from "./stagesDraft";

const stage = (
  id: string,
  kind: PipelineStageWithCount["kind"],
  position: number,
  dealCount = 0,
): PipelineStageWithCount => ({
  id, pipelineId: "p1", name: id, color: "blue", kind, position, dealCount,
});

const stages = [
  stage("Base", "ENTRY", 0),
  stage("Contato", "CUSTOM", 1, 4),
  stage("Proposta", "CUSTOM", 2),
  stage("Concluído", "EXIT", 3),
];

describe("stages draft", () => {
  it("starts from the stages between Base and Concluído, with their deals", () => {
    expect(draftFrom(stages).map((s) => [s.key, s.dealCount])).toEqual([
      ["Contato", 4],
      ["Proposta", 0],
    ]);
  });

  it("adds after a stage or right after Base, up to 18", () => {
    const draft = draftFrom(stages);
    const added = addStageAfter(draft, -1, { name: "Nova", color: "pink" });
    expect(added.map((s) => s.name)).toEqual(["Nova", "Contato", "Proposta"]);
    expect(added[0]?.id).toBeUndefined();
    const full = Array.from({ length: 18 }, (_, i) => ({ key: `k${i}`, name: "E", color: "blue" as const, dealCount: 0 }));
    expect(canAddStage(full)).toBe(false);
    expect(addStageAfter(full, 0, { name: "X", color: "blue" })).toBe(full);
  });

  it("moves one step, never past the ends", () => {
    const draft = draftFrom(stages);
    expect(moveStage(draft, 0, 1).map((s) => s.key)).toEqual(["Proposta", "Contato"]);
    expect(moveStage(draft, 0, -1)).toBe(draft);
    expect(moveStage(draft, 1, 1)).toBe(draft);
  });

  it("renames, removes and saves trimmed, a new stage with no id", () => {
    let draft = addStageAfter(draftFrom(stages), 1, { name: " Reunião ", color: "teal" });
    draft = updateStage(draft, "Contato", { name: "  " });
    expect(isDraftValid(draft)).toBe(false);
    draft = removeStage(draft, "Contato");
    expect(isDraftValid(draft)).toBe(true);
    expect(toSaveInput(draft)).toEqual([
      { id: "Proposta", name: "Proposta", color: "blue" },
      { name: "Reunião", color: "teal" },
    ]);
  });
});
