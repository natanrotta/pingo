import { fromJsonSchema } from "@modelcontextprotocol/server";
import { AI_ACTION_KINDS, PLATFORM_FEATURES } from "@pingo/shared-types";
import { AGENT_ACTIONS } from "@modules/public-api/application/action";
import { MCP_INSTRUCTIONS, MCP_TOOLS, mcpReference } from "./mcp-catalog";
import { answerSchema } from "./output-schema";
import { allowsTool } from "./tool-features";

const actions = new Set(AGENT_ACTIONS.map(({ name }) => name));
const tool = (name: string) => {
  const found = MCP_TOOLS.find((one) => one.name === name);
  if (!found) throw new Error(`No tool ${name}`);
  return found;
};

describe("the MCP catalog", () => {
  it("has one tool per name", () => {
    const names = MCP_TOOLS.map(({ name }) => name);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(MCP_TOOLS.map((one) => [one.name, one] as const))(
    "%s says all a client needs",
    (name, one) => {
      expect(one.title).not.toBe("");
      expect(one.description.length).toBeGreaterThan(20);
      // A module of the plan.
      expect(allowsTool(PLATFORM_FEATURES, name, one.readOnly)).toBe(true);
      // What may go wrong if it is called without asking.
      expect(one.hints).toEqual({
        destructive: expect.any(Boolean),
        idempotent: expect.any(Boolean),
        openWorld: expect.any(Boolean),
      });
      if (one.readOnly) {
        expect(one.hints.destructive).toBe(false);
        expect(one.output).toBeDefined();
      }
    },
  );

  it("describes answers with schemas a client can read", () => {
    for (const { output } of MCP_TOOLS) {
      if (output)
        expect(() => fromJsonSchema(answerSchema(output))).not.toThrow();
    }
  });

  it.each([...actions])("%s is an action of the policy", (name) => {
    expect(AI_ACTION_KINDS.some(({ tools }) => tools.includes(name))).toBe(
      true,
    );
  });

  it("takes the work and the reason in every action", () => {
    for (const name of actions) {
      expect(tool(name).inputSchema.properties).toMatchObject({
        reason: { type: "string" },
        workId: { type: "string" },
      });
      expect(tool(name).readOnly).toBe(false);
    }
  });

  it("names no tool in the policy that is not there", () => {
    for (const { tools } of AI_ACTION_KINDS) {
      for (const name of tools) expect(tool(name).readOnly).toBe(false);
    }
  });

  it("says that what deletes is destructive, and what sends goes out", () => {
    const deletes = MCP_TOOLS.filter(({ name }) =>
      /_(delete|cancel|disconnect)$/.test(name),
    );
    expect(deletes.length).toBeGreaterThan(5);
    for (const { hints } of deletes) expect(hints.destructive).toBe(true);
    for (const name of [
      "messages_send",
      "chats_start",
      "instagram_reply",
      "email_templates_send_test",
    ]) {
      expect(tool(name).hints).toEqual({
        destructive: false,
        idempotent: false,
        openWorld: true,
      });
    }
  });

  it("explains the cycle of a work with tools that exist", () => {
    const names = new Set(MCP_TOOLS.map(({ name }) => name));
    const cited = ["work_next", "workId", "work_done", "work_list"];
    for (const word of cited) expect(MCP_INSTRUCTIONS).toContain(word);
    const tools = MCP_INSTRUCTIONS.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [];
    const notTools = new Set(["pending_approval"]);
    expect(
      tools.filter((word) => !names.has(word) && !notTools.has(word)),
    ).toEqual([]);
  });

  it("gives the dashboard the same tools", () => {
    expect(mcpReference().tools.map(({ name }) => name)).toEqual(
      MCP_TOOLS.map(({ name }) => name),
    );
  });
});
