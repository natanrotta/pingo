import { describe, expect, it } from "vitest";
import { AGENT_COLOR_COUNT } from "@pingo/shared-types";
import { agentColorToken } from "./agentColors";

describe("agentColorToken", () => {
  it("names the token of an index and wraps one out of the palette", () => {
    expect(agentColorToken(2)).toBe("agent.2");
    expect(agentColorToken(AGENT_COLOR_COUNT)).toBe("agent.0");
    expect(agentColorToken(1.5)).toBe("agent.0");
  });
});
