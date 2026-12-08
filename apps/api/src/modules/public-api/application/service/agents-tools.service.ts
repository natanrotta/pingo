import { container } from "tsyringe";
import { z } from "zod";
import { AI_ACTION_STATUSES } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import {
  GetAiActionUseCase,
  ListAiActionsUseCase,
} from "@modules/ai-actions/application/use-case/actions";
import { DescribeAgentsUseCase } from "@modules/ai-actions/application/use-case/agents";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import type {
  DealCard,
  DealFilter,
  IDealsRepository,
} from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import {
  GetActionArgsSchema,
  ListActionsArgsSchema,
  MAX_ACTIONS_PAGE,
  MyWorkArgsSchema,
} from "@modules/public-api/application/dto/mcp-tool.dto";
import { ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { wrapUntrusted } from "./untrusted-data.builder";
import type { ToolContent, WhatsAppTool } from "./whatsapp-tools.service";

// The names are the account's own labels, typed by its user or taken from the
// URL of a connection: not text a contact wrote.
const plain = (value: unknown): ToolContent[] => [
  { type: "text", text: JSON.stringify(value) },
];

const GetArgsSchema = z.object({ key: z.string().trim().min(1) }).strict();

/** A chat's name, a reason, a deal's contact: some of it came from outside. */
const untrusted = (value: unknown): ToolContent[] => [
  { type: "text", text: wrapUntrusted(value) },
];

/** These read what one agent did and holds: the connection must be one. */
const agentOf = (agent: Agent | null): Agent => {
  if (!agent) {
    throw new ForbiddenError(
      "Connect through the agent's URL",
      undefined,
      ErrorCodes.AGENT_REQUIRED,
    );
  }
  return agent;
};

/** How much of each kind `my_work` shows: a summary, not a list to page. */
const MY_WORK_LIMIT = 50;

/** The agent's chats, the most recent first. */
const chatsOf = async (accountId: string, agentId: string) => {
  const { chats, next } = await container
    .resolve<IConversationsRepository>(DI_TOKENS.ConversationsRepository)
    .listInbox(accountId, {
      tab: "all",
      assignee: { agentId },
      limit: MY_WORK_LIMIT,
    });
  return {
    items: chats.map((preview) => {
      const chat = preview.toJSON();
      return {
        chatId: chat.id,
        deviceId: chat.deviceId,
        type: chat.type,
        jid: chat.jid,
        name: chat.name,
        phone: chat.phone,
        contactId: chat.contactId,
        isGroup: chat.isGroup,
        unreadCount: chat.unreadCount,
        waitingSince: chat.waitingSince,
        lastMessageAt: chat.lastMessageAt,
        windowClosesAt: chat.windowClosesAt,
      };
    }),
    hasMore: next !== null,
  };
};

/**
 * The agent's open deals, in every pipeline. The deals are read a column at
 * a time, as the board reads them: only the columns that have one of its.
 */
const dealsOf = async (accountId: string, agentId: string) => {
  const deals = container.resolve<IDealsRepository>(DI_TOKENS.DealsRepository);
  const pipelines = await container
    .resolve<IPipelinesRepository>(DI_TOKENS.PipelinesRepository)
    .listSummaries(accountId);
  const filter: DealFilter = { assignee: { agentId }, statuses: ["OPEN"] };
  const cards: DealCard[] = [];
  let total = 0;
  for (const { pipeline, dealCount } of pipelines) {
    if (dealCount === 0) continue;
    const { byStage } = await deals.board(accountId, pipeline.id, filter);
    for (const [stageId, count] of byStage) {
      total += count;
      const room = MY_WORK_LIMIT - cards.length;
      if (count === 0 || room <= 0) continue;
      const page = await deals.listColumn(accountId, {
        pipelineId: pipeline.id,
        stageId,
        filter,
        sort: "longestInStage",
        limit: room,
      });
      cards.push(...page.cards);
    }
  }
  return {
    items: cards.map(dealCardDTO).map(({ contact, ...deal }) => ({
      ...deal,
      contact: { id: contact.id, name: contact.name, phone: contact.phone },
    })),
    hasMore: total > cards.length,
  };
};

/**
 * Who the agents of the account are and what each may do. An orchestrator
 * reads it once and gives each agent only the tools of the actions that are
 * not `blocked`.
 */
/**
 * An action as its agent reads it. The code is what the user answers a
 * WhatsApp notice with, and a device's webhook addresses are settings of the
 * account: neither is the agent's to read.
 */
const forAgent = <Row extends { code?: unknown; body?: unknown }>(
  row: Row,
): Omit<Row, "code"> => {
  const rest: Omit<Row, "code"> & { code?: unknown } = { ...row };
  delete rest.code;
  const body = rest.body as { kind?: unknown } | null | undefined;
  return body?.kind === "webhooks" ? { ...rest, body: null } : rest;
};

export const AGENTS_TOOLS: WhatsAppTool[] = [
  {
    name: "agents_list",
    title: "List agents and policies",
    description:
      "Lists the account's agents and, for each action, the agent's mode: direct (done at once), approval (waits for the user) or blocked (refused), with the tools that perform it. Each agent connects through its own URL, /api/mcp/a/<key>.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    run: async (raw, { access }) => {
      z.object({})
        .strict()
        .parse(raw ?? {});
      return plain(
        await container
          .resolve(DescribeAgentsUseCase)
          .execute(access.accountId),
      );
    },
  },
  {
    name: "agents_get",
    title: "One agent's policy",
    description:
      "The same as agents_list, for one agent. Without key, the agent of this connection.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        key: {
          type: "string",
          description: "The agent's id, as in its URL (for example sdr-bot).",
        },
      },
      additionalProperties: false,
    },
    run: async (raw, { access, agent }) => {
      const key =
        raw && Object.keys(raw).length > 0
          ? GetArgsSchema.parse(raw).key
          : (agent?.key ?? GetArgsSchema.parse(raw ?? {}).key);
      return plain(
        await container
          .resolve(DescribeAgentsUseCase)
          .one(access.accountId, key),
      );
    },
  },
  {
    name: "actions_get",
    title: "One of your actions",
    description:
      "Reads one action you asked for, by the actionId a tool returned: its status (pending while it waits for the user; approved, refused, executed, failed, blocked; handoff_open until the user takes a handoff, then handoff_assumed), why it failed, and what happened to it. Call it to learn what the user decided instead of repeating the call.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        actionId: {
          type: "string",
          description: "The actionId of the answer of a tool that writes.",
        },
      },
      required: ["actionId"],
      additionalProperties: false,
    },
    run: async (raw, { access, agent }) => {
      const { id } = agentOf(agent);
      const { actionId } = GetActionArgsSchema.parse(raw ?? {});
      return untrusted(
        forAgent(
          await container
            .resolve(GetAiActionUseCase)
            .execute({ accountId: access.accountId, actionId, agentId: id }),
        ),
      );
    },
  },
  {
    name: "actions_list",
    title: "Your actions",
    description:
      "Lists what you did and asked for, newest first: only your own actions. By default the ones that are settled; with open true, the approvals and handoffs that still wait for the user. For more, pass nextCursor as cursor.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        open: {
          type: "boolean",
          description:
            "true: what waits for the user. false (default): everything else.",
        },
        statuses: {
          type: "array",
          items: { type: "string", enum: [...AI_ACTION_STATUSES] },
          description: "Only these statuses.",
        },
        cursor: {
          type: "string",
          description: "nextCursor of the previous page.",
        },
        limit: {
          type: "integer",
          minimum: 1,
          maximum: MAX_ACTIONS_PAGE,
          description: "How many to return. Default 20.",
        },
      },
      additionalProperties: false,
    },
    run: async (raw, { access, agent }) => {
      const { id } = agentOf(agent);
      const { open, ...filter } = ListActionsArgsSchema.parse(raw ?? {});
      const { items, nextCursor } = await container
        .resolve(ListAiActionsUseCase)
        .execute({
          accountId: access.accountId,
          tab: open ? "pending" : "history",
          agentIds: [id],
          ...filter,
        });
      return untrusted({ items: items.map(forAgent), nextCursor });
    },
  },
  {
    name: "my_work",
    title: "What is yours",
    description:
      "What you hold now: the chats you are the assignee of (most recent first), your open deals (longest in their stage first) and your requests that wait for the user (approvals and handoffs). Up to 50 of each; hasMore says there are more. Start a session here to pick up where you stopped.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    run: async (raw, { access, agent }) => {
      const { id } = agentOf(agent);
      MyWorkArgsSchema.parse(raw ?? {});
      const { accountId } = access;
      const [chats, deals, pending] = await Promise.all([
        chatsOf(accountId, id),
        dealsOf(accountId, id),
        container.resolve(ListAiActionsUseCase).execute({
          accountId,
          tab: "pending",
          agentIds: [id],
          limit: MY_WORK_LIMIT,
        }),
      ]);
      return untrusted({
        chats,
        deals,
        pending: {
          items: pending.items.map(forAgent),
          hasMore: pending.nextCursor !== null,
        },
      });
    },
  },
];
