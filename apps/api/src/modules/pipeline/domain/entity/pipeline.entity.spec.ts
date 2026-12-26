import { makePipeline } from "@modules/pipeline/test/pipeline.factory";
import { Pipeline } from "./pipeline.entity";

describe("Pipeline", () => {
  it("is born with Base first and Concluído last", () => {
    expect(Pipeline.initialStages()).toEqual([
      { name: "Base", color: "gray", kind: "ENTRY", position: 0 },
      { name: "Concluído", color: "green", kind: "EXIT", position: 1 },
    ]);
  });

  it("puts its group and order on the wire", () => {
    expect(makePipeline().toJSON()).toEqual({
      id: "pipeline-1",
      groupId: "group-1",
      name: "Inbound",
      position: 0,
      stalledDays: null,
    });
  });
});
