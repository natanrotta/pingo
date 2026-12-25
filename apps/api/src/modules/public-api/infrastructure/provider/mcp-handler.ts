import { allowsTool } from "../../application/service/tool-features";
import {
  createMcpHandler,
  fromJsonSchema,
  type McpHttpHandler,
  McpServer,
} from "@modelcontextprotocol/server";
import { ZodError } from "zod";
import type { ApiAccess } from "@modules/account/domain/entity/api-token.entity";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import {
  MCP_PROMPTS,
  type McpPrompt,
} from "@modules/public-api/application/service/mcp-prompts";
import type { ToolContent } from "@modules/public-api/application/service/tool-answer";
import type { WhatsAppTool } from "@modules/public-api/application/service/whatsapp-tools.service";
import {
  MCP_INSTRUCTIONS as INSTRUCTIONS,
  MCP_TOOLS as TOOLS,
} from "@modules/public-api/application/service/mcp-catalog";
import { answerSchema } from "@modules/public-api/application/service/output-schema";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import { AppError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { i18n } from "@shared/i18n";

/** Who an MCP request is: the token's account and, on an agent's URL, the agent. */
export interface McpIdentity {
  access: ApiAccess;
  agent: Agent | null;
}

interface ToolResult {
  // The SDK's result type is open to extra fields.
  [key: string]: unknown;
  content: ToolContent[];
  /** The same answer as data. The SDK checks it against `outputSchema`. */
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

const failed = (text: string): ToolResult => ({
  content: [{ type: "text", text }],
  isError: true,
});

/** The answer as the protocol carries it: text for every client, and as data
 *  for the ones that read it so. */
function resultOf(answer: ToolContent[]): ToolResult {
  let data: Record<string, unknown> | undefined;
  const content = answer.map((part): ToolContent => {
    if (part.type !== "text") return part;
    const { structured, ...text } = part;
    if (structured) data = { ...structured };
    return text;
  });
  return { content, ...(data && { structuredContent: data }) };
}

/** Runs a tool. Errors go back as text the model can act on. */
export async function runTool(
  tool: WhatsAppTool,
  args: unknown,
  { access, agent }: McpIdentity,
  signal: AbortSignal,
  logger: ILoggerProvider,
): Promise<ToolResult> {
  try {
    // Already filtered by `registerTool`. Checked again, where the call is made.
    if (
      access.features &&
      !allowsTool(access.features, tool.name, tool.readOnly)
    )
      return failed("Module unavailable");
    if (!tool.readOnly && !agent) {
      return failed(
        `${ErrorCodes.AGENT_REQUIRED}: ${i18n.t(`errors:${ErrorCodes.AGENT_REQUIRED}`, { lng: "en" })}`,
      );
    }
    return resultOf(await tool.run(args, { access, agent, signal }));
  } catch (error) {
    if (error instanceof ZodError) {
      const problems = error.issues.map(
        ({ path, message }) => `${path.join(".") || "arguments"}: ${message}`,
      );
      return failed(`Invalid arguments. ${problems.join("; ")}`);
    }
    if (error instanceof AppError && error.isOperational) {
      // A bad request explains itself; the rest has a message per code.
      const message =
        error.statusCode === 400
          ? error.message
          : i18n.t(`errors:${error.code}`, { lng: "en" });
      return failed(`${error.code}: ${message}`);
    }
    logger.error(
      {
        tool: tool.name,
        tokenId: access.tokenId,
        agentId: agent?.id,
        message: error instanceof Error ? error.message : String(error),
      },
      "mcp tool failed",
    );
    return failed("Something went wrong in Pingo. Try again in a moment.");
  }
}

/**
 * The MCP endpoint, without state: every request is complete and builds its own
 * server. An agent's URL gets every tool; the URL that names no agent gets only
 * the ones that read. It serves the 2026-07-28
 * revision and, on the same URL, the clients that still use the 2025 ones.
 *
 * `authInfo` must come from the token middleware and the controller: the SDK
 * does not check it.
 */
export function createWhatsAppMcpHandler(
  logger: ILoggerProvider,
): McpHttpHandler {
  return createMcpHandler(
    ({ authInfo }) => {
      const identity = authInfo?.extra?.["identity"] as McpIdentity | undefined;
      const server = new McpServer(
        { name: "pingo", title: "Pingo (WhatsApp)", version: "1.0.0" },
        { instructions: INSTRUCTIONS },
      );
      if (!identity) return server; // no identity, no tools
      const offered = TOOLS.filter(
        (tool) =>
          (tool.readOnly || identity.agent) &&
          (!identity.access.features ||
            allowsTool(identity.access.features, tool.name, tool.readOnly)),
      );
      for (const tool of offered) register(server, tool, identity);
      // A ready command is offered only where every tool it names is.
      const names = new Set(offered.map(({ name }) => name));
      for (const prompt of MCP_PROMPTS) {
        if (prompt.tools.every((name) => names.has(name))) {
          registerPrompt(server, prompt);
        }
      }
      return server;
    },
    {
      // Not the message: it can repeat part of the request.
      onerror: (error) =>
        logger.warn({ kind: error.name }, "mcp request rejected"),
    },
  );

  function registerPrompt(server: McpServer, prompt: McpPrompt): void {
    const config = { title: prompt.title, description: prompt.description };
    if (!prompt.argsSchema) {
      server.registerPrompt(prompt.name, config, () => prompt.get());
      return;
    }
    server.registerPrompt(
      prompt.name,
      {
        ...config,
        argsSchema: fromJsonSchema<Record<string, unknown>>(
          prompt.argsSchema as Parameters<typeof fromJsonSchema>[0],
        ),
      },
      (args) => prompt.get(args),
    );
  }

  function register(
    server: McpServer,
    tool: WhatsAppTool,
    identity: McpIdentity,
  ): void {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: fromJsonSchema<Record<string, unknown>>(
          tool.inputSchema as Parameters<typeof fromJsonSchema>[0],
        ),
        ...(tool.output && {
          outputSchema: fromJsonSchema<Record<string, unknown>>(
            answerSchema(tool.output) as Parameters<typeof fromJsonSchema>[0],
          ),
        }),
        annotations: {
          title: tool.title,
          readOnlyHint: tool.readOnly,
          destructiveHint: tool.hints.destructive,
          idempotentHint: tool.hints.idempotent,
          openWorldHint: tool.hints.openWorld,
        },
      },
      (args, context) =>
        runTool(tool, args, identity, context.mcpReq.signal, logger),
    );
  }
}
