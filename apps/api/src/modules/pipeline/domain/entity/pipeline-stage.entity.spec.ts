import { ErrorCodes } from "@shared/error/error-codes";
import { makePipelineStage } from "@modules/pipeline/test/pipeline.factory";

describe("PipelineStage", () => {
  it.each(["ENTRY", "EXIT"] as const)("never changes a %s stage", (kind) => {
    const stage = makePipelineStage({ kind });
    expect(stage.isFixed).toBe(true);
    expect(() => stage.assertEditable()).toThrow(
      expect.objectContaining({ code: ErrorCodes.PIPELINE_STAGE_FIXED }),
    );
  });

  it("lets a custom stage change", () => {
    const stage = makePipelineStage();
    expect(stage.isFixed).toBe(false);
    expect(stage.isExit).toBe(false);
    expect(() => stage.assertEditable()).not.toThrow();
  });

  it("knows Concluído", () => {
    expect(makePipelineStage({ kind: "EXIT" }).isExit).toBe(true);
  });
});
