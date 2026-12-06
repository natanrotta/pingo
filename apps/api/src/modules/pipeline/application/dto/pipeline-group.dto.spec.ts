import type { z } from "zod";
import type {
  CreatePipelineGroupRequestDTO,
  UpdatePipelineGroupRequestDTO,
} from "@pingo/shared-types";
import {
  CreatePipelineGroupDTOSchema,
  UpdatePipelineGroupDTOSchema,
} from "./pipeline-group.dto";

describe("CreatePipelineGroupDTOSchema", () => {
  it("trims the name", () => {
    expect(
      CreatePipelineGroupDTOSchema.parse({
        name: "  Vendas ",
        color: "teal",
        emoji: "🚀",
      }),
    ).toEqual({ name: "Vendas", color: "teal", emoji: "🚀" });
  });

  it.each<Record<string, unknown>>([
    { name: " ", color: "blue", emoji: "🚀" },
    { name: "x".repeat(61), color: "blue", emoji: "🚀" },
    { name: "Vendas", color: "orange", emoji: "🚀" },
    { name: "Vendas", color: "blue", emoji: "🦄" },
    { name: "Vendas", color: "blue" },
    { name: "Vendas", color: "blue", emoji: "🚀", isDefault: true },
  ])("refuses %j", (body) => {
    expect(CreatePipelineGroupDTOSchema.safeParse(body).success).toBe(false);
  });

  it("accepts exactly the body the shared contract declares", () => {
    expectTypeOf<
      z.input<typeof CreatePipelineGroupDTOSchema>
    >().toEqualTypeOf<CreatePipelineGroupRequestDTO>();
    expectTypeOf<
      z.input<typeof UpdatePipelineGroupDTOSchema>
    >().toEqualTypeOf<UpdatePipelineGroupRequestDTO>();
  });
});

describe("UpdatePipelineGroupDTOSchema", () => {
  it("takes any one field, and refuses nothing to change", () => {
    expect(UpdatePipelineGroupDTOSchema.parse({ emoji: "🔥" })).toEqual({
      emoji: "🔥",
    });
    expect(UpdatePipelineGroupDTOSchema.safeParse({}).success).toBe(false);
  });
});
