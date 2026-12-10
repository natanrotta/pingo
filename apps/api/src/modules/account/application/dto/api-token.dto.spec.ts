import { CreateApiTokenDTOSchema } from "./api-token.dto";

const AGENT = "7c9e6679-7425-40de-944b-e07fc1f90ae7";

describe("CreateApiTokenDTOSchema", () => {
  it("accepts a token for every agent, with no list", () => {
    expect(
      CreateApiTokenDTOSchema.parse({ name: " Agente ", agentAccess: "all" }),
    ).toEqual({ name: "Agente", agentAccess: "all", agentIds: [] });
  });

  it("accepts a token for chosen agents, once each", () => {
    expect(
      CreateApiTokenDTOSchema.parse({
        name: "Agente",
        agentAccess: "selected",
        agentIds: [AGENT, AGENT],
      }).agentIds,
    ).toEqual([AGENT]);
  });

  it.each<Record<string, unknown>>([
    { agentAccess: "selected" },
    { agentAccess: "selected", agentIds: [] },
    { agentAccess: "selected", agentIds: ["not-an-id"] },
    { agentAccess: "all", agentIds: [AGENT] },
    { agentAccess: "some" },
    { name: "" },
    { scopes: ["read"] },
  ])("refuses %j", (change) => {
    expect(
      CreateApiTokenDTOSchema.safeParse({
        name: "Agente",
        agentAccess: "all",
        ...change,
      }).success,
    ).toBe(false);
  });
});
