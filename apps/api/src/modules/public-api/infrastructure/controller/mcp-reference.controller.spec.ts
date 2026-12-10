import type { Request, Response } from "express";
import { McpReferenceController } from "./mcp-reference.controller";
import { MCP_TOOLS } from "@modules/public-api/application/service/mcp-catalog";
import { MCP_PROMPTS } from "@modules/public-api/application/service/mcp-prompts";

function mockRes() {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  return { res: { status, json } as unknown as Response, status, json };
}

describe("McpReferenceController", () => {
  it("serves every tool and prompt the server offers, without what runs them", () => {
    const { res, status, json } = mockRes();
    new McpReferenceController().get({} as Request, res);

    expect(status).toHaveBeenCalledWith(200);
    const { data } = json.mock.calls[0]![0] as {
      data: {
        instructions: string;
        tools: Record<string, unknown>[];
        prompts: Record<string, unknown>[];
      };
    };
    expect(data.instructions).toContain("Pingo");
    expect(data.tools.map(({ name }) => name)).toEqual(
      MCP_TOOLS.map(({ name }) => name),
    );
    expect(data.prompts.map(({ name }) => name)).toEqual(
      MCP_PROMPTS.map(({ name }) => name),
    );
    for (const tool of data.tools) {
      expect(tool).not.toHaveProperty("run");
      expect(tool).toMatchObject({
        readOnly: expect.any(Boolean),
        inputSchema: { type: "object" },
      });
    }
  });

  it("marks the reads and the writes", () => {
    const { res, json } = mockRes();
    new McpReferenceController().get({} as Request, res);
    const tools = (
      json.mock.calls[0]![0] as {
        data: { tools: { name: string; readOnly: boolean }[] };
      }
    ).data.tools;
    expect(tools.some(({ readOnly }) => readOnly)).toBe(true);
    expect(tools.some(({ readOnly }) => !readOnly)).toBe(true);
  });
});
