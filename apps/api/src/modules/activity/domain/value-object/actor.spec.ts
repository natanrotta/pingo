import { describe, expect, it } from "vitest";
import {
  agentOrigin,
  isSelfAssignment,
  SYSTEM_ORIGIN,
  userOrigin,
} from "./actor";

describe("actor", () => {
  it("names the origin of a change", () => {
    expect(userOrigin("u1")).toEqual({
      actor: { type: "user", userId: "u1" },
      source: "dashboard",
    });
    expect(userOrigin("u1", "api").source).toBe("api");
    expect(agentOrigin("a1")).toEqual({
      actor: { type: "agent", agentId: "a1" },
      source: "mcp",
    });
    expect(SYSTEM_ORIGIN).toEqual({ actor: null, source: "system" });
  });

  it("tells taking the work from passing it on", () => {
    const user = { type: "user", userId: "u1" } as const;
    const agent = { type: "agent", agentId: "a1" } as const;
    expect(isSelfAssignment(user, user)).toBe(true);
    expect(isSelfAssignment(agent, agent)).toBe(true);
    expect(isSelfAssignment(user, { type: "user", userId: "u2" })).toBe(false);
    expect(isSelfAssignment(user, agent)).toBe(false);
    expect(isSelfAssignment(agent, null)).toBe(false);
    expect(isSelfAssignment(null, user)).toBe(false);
  });
});
