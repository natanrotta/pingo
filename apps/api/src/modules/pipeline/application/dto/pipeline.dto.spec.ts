import type { z } from "zod";
import type {
  CreatePipelineRequestDTO,
  UpdatePipelineRequestDTO,
} from "@pingo/shared-types";
import {
  CreatePipelineDTOSchema,
  SetPipelineStalledDTOSchema,
  UpdatePipelineDTOSchema,
} from "./pipeline.dto";

const GROUP = "8d5e0c1a-4f7b-4f6e-9a51-2b1d3c4e5f60";

describe("CreatePipelineDTOSchema", () => {
  it("takes a name, and a group when there is one", () => {
    expect(CreatePipelineDTOSchema.parse({ name: " Inbound " })).toEqual({
      name: "Inbound",
    });
    expect(
      CreatePipelineDTOSchema.parse({ name: "Inbound", groupId: GROUP }),
    ).toEqual({ name: "Inbound", groupId: GROUP });
  });

  it.each<Record<string, unknown>>([
    { name: "" },
    { name: "Inbound", groupId: "nope" },
    { name: "Inbound", position: 3 },
  ])("refuses %j", (body) => {
    expect(CreatePipelineDTOSchema.safeParse(body).success).toBe(false);
  });

  it("accepts exactly the body the shared contract declares", () => {
    expectTypeOf<
      z.input<typeof CreatePipelineDTOSchema>
    >().toEqualTypeOf<CreatePipelineRequestDTO>();
    expectTypeOf<
      z.input<typeof UpdatePipelineDTOSchema>
    >().toEqualTypeOf<UpdatePipelineRequestDTO>();
  });
});

describe("UpdatePipelineDTOSchema", () => {
  it("refuses nothing to change", () => {
    expect(UpdatePipelineDTOSchema.safeParse({}).success).toBe(false);
    expect(UpdatePipelineDTOSchema.parse({ groupId: GROUP })).toEqual({
      groupId: GROUP,
    });
  });
});

describe("SetPipelineStalledDTOSchema", () => {
  const ok = (body: unknown) =>
    SetPipelineStalledDTOSchema.safeParse(body).success;

  it("takes 1 to 365 whole days, or null to stop", () => {
    for (const days of [1, 365, null]) expect(ok({ days })).toBe(true);
    for (const days of [0, 366, 1.5, "3", undefined]) {
      expect(ok({ days })).toBe(false);
    }
  });
});
