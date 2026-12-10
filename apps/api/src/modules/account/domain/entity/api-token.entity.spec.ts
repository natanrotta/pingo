import { makeApiToken } from "@modules/account/test/api-token.factory";
import { canUseAgent } from "./api-token.entity";

const token = makeApiToken({
  id: "t1",
  accountId: "a",
  agentAccess: "selected",
  agentIds: ["g1"],
});

describe("ApiToken", () => {
  it("toJSON has the settings and the prefix, never a secret or the account", () => {
    expect(token.toJSON()).toEqual({
      id: "t1",
      name: "Agent",
      agentAccess: "selected",
      agentIds: ["g1"],
      prefix: "pgo_abcd…wxyz",
      createdAt: "2025-01-01T00:00:00.000Z",
      lastUsedAt: null,
    });
  });

  it("access says who the request is and which agents it may be", () => {
    expect(token.access).toEqual({
      tokenId: "t1",
      accountId: "a",
      agentAccess: "selected",
      agentIds: ["g1"],
    });
  });

  it("a selected token reaches only its agents; an `all` one, every agent", () => {
    expect(canUseAgent(token.access, "g1")).toBe(true);
    expect(canUseAgent(token.access, "g2")).toBe(false);
    expect(
      canUseAgent({ ...token.access, agentAccess: "all", agentIds: [] }, "g2"),
    ).toBe(true);
  });
});
