import { describe, expect, it } from "vitest";
import type { McpToolReferenceDTO } from "@pingo/shared-types";
import { mcpExampleCall, mcpGroupOf, mcpParams } from "./mcpReference";

const tool: McpToolReferenceDTO = {
  name: "messages_send",
  title: "Send",
  description: "",
  readOnly: false,
  inputSchema: {
    type: "object",
    properties: {
      caption: { type: "string", description: "Optional." },
      to: { type: "string", description: "Who." },
      kind: { type: "string", enum: ["text", "image"], description: "" },
      tags: { type: "array", items: { type: "string" }, description: "" },
      count: { type: "integer" },
    },
    required: ["to", "kind", "tags", "count"],
  },
};

describe("mcpReference", () => {
  it("groups a tool by its prefix", () => {
    expect(mcpGroupOf("pipeline_groups_create")).toBe("deals");
    expect(mcpGroupOf("pipelines_list")).toBe("deals");
    expect(mcpGroupOf("my_work")).toBe("account");
    expect(mcpGroupOf("work_next")).toBe("account");
    expect(mcpGroupOf("devices_stats")).toBe("channels");
    expect(mcpGroupOf("instagram_reply")).toBe("chats");
    expect(mcpGroupOf("something_new")).toBe("other");
  });

  it("reads the arguments from the schema, the required ones first", () => {
    const params = mcpParams(tool);
    expect(params.map(({ name }) => name)).toEqual([
      "to",
      "kind",
      "tags",
      "count",
      "caption",
    ]);
    expect(params.find(({ name }) => name === "kind")).toMatchObject({
      type: "enum",
      values: ["text", "image"],
    });
    expect(params.find(({ name }) => name === "tags")?.type).toBe("string[]");
    expect(params.find(({ name }) => name === "count")?.description).toBe("");
  });

  it("writes a tools/call with the required arguments", () => {
    expect(JSON.parse(mcpExampleCall(tool))).toEqual({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "messages_send",
        arguments: { to: "…", kind: "text", tags: [], count: 1 },
      },
    });
  });
});
