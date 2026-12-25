import { PLATFORM_FEATURES } from "@pingo/shared-types";
import { MCP_TOOLS } from "./mcp-catalog";
import { allowsTool } from "./tool-features";
describe("MCP feature coverage", () => {
  it("requires an explicit rule for every catalog entry", () => {
    expect(
      MCP_TOOLS.filter(
        (t) => !allowsTool(PLATFORM_FEATURES, t.name, t.readOnly),
      ).map((t) => t.name),
    ).toEqual([]);
    expect(allowsTool(PLATFORM_FEATURES, "unknown", true)).toBe(false);
  });
  it("distinguishes transports, resources and writes", () => {
    const keys = ["PUBLIC_API", "MCP", "CONTACTS"];
    expect(allowsTool(keys, "contacts_list", true)).toBe(true);
    expect(allowsTool(keys, "contacts_create", false)).toBe(false);
    expect(allowsTool(keys, "deals_list", true)).toBe(false);
    expect(allowsTool(["MCP", "CONTACTS"], "contacts_list", true)).toBe(false);
  });
  it("offers the log to who reads any module it tells about", () => {
    const base = ["PUBLIC_API", "MCP"];
    for (const key of ["CONTACTS", "PIPELINE", "INBOX", "AI_ACTIONS"])
      expect(allowsTool([...base, key], "events_list", true)).toBe(true);
    expect(allowsTool([...base, "TAGS"], "events_list", true)).toBe(false);
  });
});
