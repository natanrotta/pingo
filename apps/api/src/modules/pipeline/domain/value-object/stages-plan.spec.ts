import { makePipelineStage } from "@modules/pipeline/test/pipeline.factory";
import { ErrorCodes } from "@shared/error/error-codes";
import { planStages } from "./stages-plan";

const base = makePipelineStage({ id: "base", kind: "ENTRY", position: 0 });
const lead = makePipelineStage({ id: "lead", kind: "CUSTOM", position: 1 });
const deal = makePipelineStage({ id: "deal", kind: "CUSTOM", position: 2 });
const done = makePipelineStage({ id: "done", kind: "EXIT", position: 3 });
const current = [done, deal, base, lead];

describe("planStages", () => {
  it("keeps Base first, puts the stages in the order sent and Concluído last", () => {
    const plan = planStages(current, [
      { id: "deal", name: "Proposta", color: "pink" },
      { name: "Nova", color: "blue" },
      { id: "lead", name: "Contato", color: "teal" },
    ]);
    expect(plan.entryId).toBe("base");
    expect(plan.kept).toEqual([
      { id: "deal", name: "Proposta", color: "pink", position: 1 },
      { id: "lead", name: "Contato", color: "teal", position: 3 },
    ]);
    expect(plan.created).toEqual([
      { name: "Nova", color: "blue", position: 2 },
    ]);
    expect(plan.exit).toEqual({ id: "done", position: 4 });
    expect(plan.removed).toEqual([]);
  });

  it("deletes the stages left out, in board order", () => {
    expect(planStages(current, []).removed).toEqual(["lead", "deal"]);
    expect(planStages(current, []).exit.position).toBe(1);
  });

  it("refuses Base or Concluído in the list, another pipeline's stage, a repeat and too many", () => {
    expect(() =>
      planStages(current, [{ id: "base", name: "X", color: "blue" }]),
    ).toThrow(
      expect.objectContaining({ code: ErrorCodes.PIPELINE_STAGE_FIXED }),
    );
    expect(() =>
      planStages(current, [{ id: "other", name: "X", color: "blue" }]),
    ).toThrow(
      expect.objectContaining({ code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND }),
    );
    expect(() =>
      planStages(current, [
        { id: "lead", name: "X", color: "blue" },
        { id: "lead", name: "Y", color: "blue" },
      ]),
    ).toThrow(
      expect.objectContaining({ code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND }),
    );
    const many = Array.from({ length: 19 }, () => ({
      name: "E",
      color: "blue" as const,
    }));
    expect(() => planStages(current, many)).toThrow(
      expect.objectContaining({ statusCode: 422 }),
    );
  });
});
