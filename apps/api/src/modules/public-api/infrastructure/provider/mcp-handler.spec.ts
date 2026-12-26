import { READS } from "@modules/public-api/application/service/tool-hints";
import { AI_ACTION_KINDS } from "@pingo/shared-types";
import { z } from "zod";
import type { ApiAccess } from "@modules/account/domain/entity/api-token.entity";
import { AGENT_ACTIONS } from "@modules/public-api/application/action";
import {
  MCP_PROMPT_TOOLS,
  MCP_PROMPTS,
} from "@modules/public-api/application/service/mcp-prompts";
import { makeAgent } from "@modules/ai-actions/test/agent.factory";
import type { WhatsAppTool } from "@modules/public-api/application/service/whatsapp-tools.service";
import { mockLoggerProvider } from "@test/mocks";
import { BadRequestError, TooManyRequestsError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { i18n } from "@shared/i18n";
import {
  createWhatsAppMcpHandler,
  type McpIdentity,
  runTool,
} from "./mcp-handler";

const access: ApiAccess = {
  tokenId: "t",
  accountId: "a",
  agentAccess: "all",
  agentIds: [],
};
const agent = makeAgent({ accountId: "a" });

describe("runTool", () => {
  const logger = mockLoggerProvider();
  const run = vi.fn<WhatsAppTool["run"]>();
  const tool: WhatsAppTool = {
    name: "tool_test",
    title: "Test",
    description: "",
    readOnly: true,
    hints: READS,
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    run,
  };
  const { signal } = new AbortController();
  const execute = (identity: McpIdentity = { access, agent: null }) =>
    runTool(tool, {}, identity, signal, logger);
  const write = (identity: McpIdentity) =>
    runTool({ ...tool, readOnly: false }, {}, identity, signal, logger);

  // The translations load in the background.
  beforeAll(() =>
    vi.waitFor(() => expect(i18n.hasLoadedNamespace("errors")).toBe(true)),
  );
  beforeEach(() => vi.clearAllMocks());

  it("answers as text and as data, and tells them apart", async () => {
    run.mockResolvedValue([
      {
        type: "text",
        text: '{"id":"1"}',
        structured: { notice: "Careful", data: { id: "1" } },
      },
      { type: "image", data: "aGk=", mimeType: "image/png" },
    ]);
    expect(await execute()).toEqual({
      content: [
        { type: "text", text: '{"id":"1"}' },
        { type: "image", data: "aGk=", mimeType: "image/png" },
      ],
      structuredContent: { notice: "Careful", data: { id: "1" } },
    });
  });

  it("returns the content", async () => {
    run.mockResolvedValue([{ type: "text", text: "ok" }]);
    expect(await execute()).toEqual({
      content: [{ type: "text", text: "ok" }],
    });
  });

  it("refuses a tool that writes without an agent, even if it was registered", async () => {
    const result = await write({ access, agent: null });
    expect(result.isError).toBe(true);
    expect(result.content).toEqual([
      { type: "text", text: expect.stringMatching(/^AGENT_REQUIRED: \S/) },
    ]);
    expect(run).not.toHaveBeenCalled();
  });

  it("runs a tool that writes as the agent of the connection", async () => {
    run.mockResolvedValue([{ type: "text", text: "sent" }]);
    expect(await write({ access, agent })).toEqual({
      content: [{ type: "text", text: "sent" }],
    });
    expect(run).toHaveBeenCalledWith({}, { access, agent, signal });
  });

  it("explains invalid arguments and known errors", async () => {
    run.mockRejectedValueOnce(z.object({ to: z.string() }).safeParse({}).error);
    expect(JSON.stringify(await execute())).toContain("to: ");

    run.mockRejectedValueOnce(
      new TooManyRequestsError("x", undefined, ErrorCodes.FIRST_CONTACT_LIMIT),
    );
    expect(JSON.stringify(await execute())).toContain(
      "FIRST_CONTACT_LIMIT: Daily limit",
    );

    run.mockRejectedValueOnce(
      new BadRequestError("pass deviceId", undefined, ErrorCodes.BAD_REQUEST),
    );
    expect(JSON.stringify(await execute())).toContain("pass deviceId");
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("never shows an unexpected error to the model", async () => {
    run.mockRejectedValue(new Error("SELECT * FROM secret"));
    const result = await execute();
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});

describe("createWhatsAppMcpHandler", () => {
  const handler = createWhatsAppMcpHandler(mockLoggerProvider());

  interface ListedTool {
    name: string;
    annotations?: { readOnlyHint?: boolean };
  }
  const listTools = async (
    identity?: McpIdentity,
    modern = false,
  ): Promise<string[]> =>
    (await fetchTools(identity, modern)).map((tool) => tool.name);
  const fetchTools = async (
    identity?: McpIdentity,
    modern = false,
  ): Promise<ListedTool[]> =>
    ((await list("tools/list", identity, modern))["tools"] ??
      []) as ListedTool[];
  const list = async (
    method: string,
    identity?: McpIdentity,
    modern = false,
    params: object = {},
  ): Promise<Record<string, unknown[] | undefined>> => {
    const version = modern ? "2026-07-28" : "2025-11-25";
    const response = await handler.fetch(
      new Request("http://pingo.internal/api/mcp", {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
          "mcp-protocol-version": version,
          ...(modern ? { "mcp-method": method } : {}),
        },
      }),
      {
        parsedBody: {
          jsonrpc: "2.0",
          id: 1,
          method,
          ...(modern
            ? {
                params: {
                  _meta: {
                    "io.modelcontextprotocol/protocolVersion": version,
                    "io.modelcontextprotocol/clientInfo": {
                      name: "spec",
                      version: "1",
                    },
                    "io.modelcontextprotocol/clientCapabilities": {},
                  },
                },
              }
            : { params }),
        },
        ...(identity
          ? {
              authInfo: {
                token: "",
                clientId: "t",
                scopes: [],
                extra: { identity },
              },
            }
          : {}),
      },
    );
    const body = await response.text();
    const json = body.includes("data: ")
      ? body
          .split("\n")
          .filter((line) => line.startsWith("data: "))
          .at(-1)!
          .slice("data: ".length)
      : body;
    const { result } = JSON.parse(json) as {
      result?: Record<string, unknown[] | undefined>;
    };
    return result ?? {};
  };

  const WRITES = [
    "messages_send",
    "messages_delete",
    "chats_start",
    "chats_mark_read",
    "chats_dismiss",
    "instagram_reply",
    "chats_handoff",
    "actions_cancel",
    "work_next",
    "work_done",
  ];
  const AGENT_READS = [
    "actions_get",
    "actions_list",
    "my_work",
    "work_events",
    "work_list",
  ];
  const READS = [
    "account_overview",
    "devices_list",
    "devices_capabilities",
    "templates_list",
    "chats_list",
    "chats_waiting",
    "chats_get",
    "chats_transcript",
    "messages_list",
    "messages_search",
    "updates_get",
    "media_download",
    "instagram_interactions",
    "contacts_list",
    "tags_list",
    "pipelines_list",
    "deals_list",
    "email_campaigns_list",
    "reports_response_time",
    "devices_stats",
    "agents_list",
    "agents_get",
  ];
  /**
   * The tools the policy names (`AI_ACTION_KINDS[].tools`) that no action
   * performs yet. Take a name out of here when its action is delivered.
   */
  const ACTION_TOOLS_STILL_MISSING: string[] = [];

  it.each([
    ["2025", false],
    ["2026-07-28", true],
  ])("serves the %s clients", async (_revision, modern) => {
    expect(await listTools({ access, agent }, modern)).toEqual(
      expect.arrayContaining([...READS, ...WRITES, ...AGENT_READS]),
    );
  });

  it("offers only the tools that read on a connection with no agent", async () => {
    const tools = await fetchTools({ access, agent: null });
    expect(tools.map((tool) => tool.annotations?.readOnlyHint)).toEqual(
      tools.map(() => true),
    );
    const names = tools.map((tool) => tool.name);
    expect(names).toEqual(expect.arrayContaining([...READS, ...AGENT_READS]));
    for (const name of WRITES) expect(names).not.toContain(name);
  });

  it("offers every tool to an agent, each write of the conversations once", async () => {
    const tools = await fetchTools({ access, agent });
    const writes = tools
      .filter((tool) => tool.annotations?.readOnlyHint === false)
      .map((tool) => tool.name);
    expect(writes).toEqual(expect.arrayContaining(WRITES));
    expect(new Set(writes).size).toBe(writes.length);
    const names = tools.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining(["agents_list", "agents_get", ...AGENT_READS]),
    );
    // No tool keeps the names of before the catalog.
    expect(names.filter((name) => name.startsWith("whatsapp_"))).toEqual([]);
  });

  it("gives every tool a name of its own", async () => {
    const names = await listTools({ access, agent });
    const repeated = names.filter(
      (name, index) => names.indexOf(name) !== index,
    );
    expect(repeated).toEqual([]);
  });

  it("has an action for every tool the policy names", async () => {
    const actions = new Set(AGENT_ACTIONS.map(({ name }) => name));
    const registered = new Set(await listTools({ access, agent }));
    const named = [...new Set(AI_ACTION_KINDS.flatMap(({ tools }) => tools))];

    expect(named.filter((name) => !actions.has(name)).sort()).toEqual(
      [...ACTION_TOOLS_STILL_MISSING].sort(),
    );
    // And every action is a tool the agent is offered.
    expect([...actions].filter((name) => !registered.has(name))).toEqual([]);
  });

  describe("the ready commands", () => {
    const promptsOf = async (identity?: McpIdentity): Promise<string[]> =>
      (
        ((await list("prompts/list", identity))["prompts"] ?? []) as {
          name: string;
        }[]
      ).map(({ name }) => name);

    it("are all offered to an agent, and each names tools that are served", async () => {
      const names = await listTools({ access, agent });
      expect(await promptsOf({ access, agent })).toEqual(
        MCP_PROMPTS.map(({ name }) => name),
      );
      expect(MCP_PROMPT_TOOLS.filter((tool) => !names.includes(tool))).toEqual(
        [],
      );
    });

    it("on a connection with no agent are only the ones that need no write", async () => {
      const reads = new Set(await listTools({ access, agent: null }));
      expect(await promptsOf({ access, agent: null })).toEqual(
        MCP_PROMPTS.filter(({ tools }) =>
          tools.every((tool) => reads.has(tool)),
        ).map(({ name }) => name),
      );
      expect(await promptsOf()).toEqual([]);
    });

    it("give their text, with the arguments they take", async () => {
      const prompt = MCP_PROMPTS.find(({ argsSchema }) => argsSchema)!;
      const [argument] = Object.keys(prompt.argsSchema!.properties);
      const { messages } = await list("prompts/get", { access, agent }, false, {
        name: prompt.name,
        arguments: { [argument!]: "3" },
      });
      expect(messages).toEqual(prompt.get({ [argument!]: "3" }).messages);
    });
  });

  it("tells an agent what a pending approval is, by the tools' new names", async () => {
    const response = await handler.fetch(
      new Request("http://pingo.internal/api/mcp", {
        method: "POST",
        headers: {
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
      }),
      {
        parsedBody: {
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-11-25",
            capabilities: {},
            clientInfo: { name: "spec", version: "1" },
          },
        },
      },
    );
    const text = await response.text();
    for (const word of [
      "account_overview",
      "devices_list",
      "updates_get",
      "chats_waiting",
      "messages_send",
      "chats_dismiss",
      "chats_handoff",
      "pending_approval",
      "actions_get",
      "actions_cancel",
      "my_work",
      "work_next",
      "work_done",
    ]) {
      expect(text).toContain(word);
    }
    expect(text).not.toMatch(/whatsapp_[a-z]/);
  });

  it("offers nothing without an identity", async () => {
    expect(await listTools()).toEqual([]);
  });
});
