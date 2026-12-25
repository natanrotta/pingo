import { describe, expect, it } from "vitest";
import type { PipelineGroupWithPipelines } from "@/modules/pipeline/domain/entities/Pipeline";
import { filterOrigins, pickOrigin } from "./originSelection";

const origin = (id: string, name: string, groupId: string) => ({
  id,
  name,
  groupId,
  position: 0,
  dealCount: 0,
  stalledDays: null,
  stageCount: 2,
});

const groups: PipelineGroupWithPipelines[] = [
  {
    id: "g1",
    name: "Geral",
    color: "gray",
    emoji: "🚀",
    isDefault: true,
    position: 0,
    pipelines: [origin("p1", "Inbound", "g1"), origin("p2", "Indicações", "g1")],
  },
  {
    id: "g2",
    name: "Marketing",
    color: "pink",
    emoji: "📣",
    isDefault: false,
    position: 1,
    pipelines: [origin("p3", "Eventos", "g2")],
  },
  { id: "g3", name: "Vazio", color: "blue", emoji: "🗂️", isDefault: false, position: 2, pipelines: [] },
];

describe("filterOrigins", () => {
  it("keeps every group with no search", () => {
    expect(filterOrigins(groups, "  ")).toBe(groups);
  });

  it("keeps the origins that match, and a group that matches by name whole", () => {
    expect(filterOrigins(groups, "inb").map((g) => g.pipelines.map((p) => p.id))).toEqual([["p1"]]);
    expect(filterOrigins(groups, "MARK")).toEqual([groups[1]]);
    expect(filterOrigins(groups, "nada")).toEqual([]);
  });
});

describe("pickOrigin", () => {
  it("opens the origin opened last while it exists, else the first", () => {
    expect(pickOrigin(groups, "p3")).toBe("p3");
    expect(pickOrigin(groups, "gone")).toBe("p1");
    expect(pickOrigin(groups, null)).toBe("p1");
    expect(pickOrigin([groups[2]!], null)).toBeNull();
  });
});
