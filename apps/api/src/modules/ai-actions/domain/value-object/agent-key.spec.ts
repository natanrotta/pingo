import {
  agentColorFromKey,
  agentKeyFromName,
  agentNameFromKey,
  isAgentKey,
} from "./agent-key";

describe("agent key", () => {
  it.each([
    ["SDR Bot", "sdr-bot"],
    ["Recepção IA", "recepcao-ia"],
    ["  Follow-up!  ", "follow-up"],
    ["a".repeat(80), "a".repeat(60)],
  ])("%s → %s", (name, key) => {
    expect(agentKeyFromName(name)).toBe(key);
  });

  it("has no key for a name with nothing usable, or with one character", () => {
    expect(agentKeyFromName("***")).toBeNull();
    expect(agentKeyFromName("A")).toBeNull();
  });

  it("accepts only lower case, digits and hyphens, from 2 to 63", () => {
    expect(isAgentKey("sdr-bot")).toBe(true);
    expect(isAgentKey("a1")).toBe(true);
    for (const bad of ["a", "-ab", "Ab", "a b", "a_b", "a".repeat(64), ""]) {
      expect(isAgentKey(bad)).toBe(false);
    }
  });

  it("names and colours an agent from its key, always the same way", () => {
    expect(agentNameFromKey("sdr-bot")).toBe("Sdr Bot");
    expect(agentColorFromKey("sdr-bot")).toBe(agentColorFromKey("sdr-bot"));
    expect(agentColorFromKey("sdr-bot")).toBeGreaterThanOrEqual(0);
    expect(agentColorFromKey("sdr-bot")).toBeLessThan(9);
  });
});
