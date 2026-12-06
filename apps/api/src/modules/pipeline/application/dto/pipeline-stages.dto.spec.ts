import { SavePipelineStagesDTOSchema } from "./pipeline-stages.dto";

const id = "7f1c2a40-8d0e-4c51-9a77-1c2b3d4e5f60";

describe("SavePipelineStagesDTOSchema", () => {
  it("takes new and kept stages, trimmed", () => {
    expect(
      SavePipelineStagesDTOSchema.parse({
        stages: [
          { id, name: " Contato ", color: "blue" },
          { name: "Proposta", color: "pink" },
        ],
      }),
    ).toEqual({
      stages: [
        { id, name: "Contato", color: "blue" },
        { name: "Proposta", color: "pink" },
      ],
    });
    expect(SavePipelineStagesDTOSchema.parse({ stages: [] })).toEqual({
      stages: [],
    });
  });

  it("refuses more than 18, a stage sent twice, an empty or long name, and other fields", () => {
    const many = Array.from({ length: 19 }, (_, i) => ({
      name: `E${i}`,
      color: "blue",
    }));
    for (const body of [
      { stages: many },
      {
        stages: [
          { id, name: "A", color: "blue" },
          { id, name: "B", color: "red" },
        ],
      },
      { stages: [{ name: "  ", color: "blue" }] },
      { stages: [{ name: "x".repeat(31), color: "blue" }] },
      { stages: [{ name: "A", color: "yellow" }] },
      { stages: [{ name: "A", color: "blue", kind: "EXIT" }] },
      { stages: [], extra: true },
    ]) {
      expect(SavePipelineStagesDTOSchema.safeParse(body).success).toBe(false);
    }
  });
});
