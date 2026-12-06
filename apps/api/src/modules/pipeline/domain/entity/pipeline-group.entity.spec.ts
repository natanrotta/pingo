import { ErrorCodes } from "@shared/error/error-codes";
import { makePipelineGroup } from "@modules/pipeline/test/pipeline.factory";

describe("PipelineGroup", () => {
  it("never deletes the default group", () => {
    expect(() =>
      makePipelineGroup({ isDefault: true }).assertDeletable(),
    ).toThrow(
      expect.objectContaining({ code: ErrorCodes.PIPELINE_GROUP_DEFAULT }),
    );
    expect(() => makePipelineGroup().assertDeletable()).not.toThrow();
  });

  it("puts what the selector shows on the wire", () => {
    expect(makePipelineGroup({ isDefault: true }).toJSON()).toEqual({
      id: "group-1",
      name: "Geral",
      color: "gray",
      emoji: "🚀",
      isDefault: true,
      position: 0,
    });
  });
});
