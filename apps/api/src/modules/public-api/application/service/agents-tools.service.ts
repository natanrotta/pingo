import { container } from "tsyringe";
import { z } from "zod";
import { AI_ACTION_STATUSES, AI_ACTION_VALID_HOURS } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import {
  CancelAiActionUseCase,
  GetAiActionUseCase,
  ListAiActionsUseCase,
} from "@modules/ai-actions/application/use-case/actions";
import { DescribeAgentsUseCase } from "@modules/ai-actions/application/use-case/agents";
import {
  FinishAgentWorkUseCase,
  ListAgentWorksUseCase,
  TakeNextWorkUseCase,
} from "@modules/ai-actions/application/use-case/works";
import type { IAgentWorksRepository } from "@modules/ai-actions/domain/repository/agent-works-repository.interface";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import type {
  DealCard,
  DealFilter,
  IDealsRepository,
} from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import {
  DoneWorkArgsSchema,
  GetActionArgsSchema,
  ListActionsArgsSchema,
  ListWorksArgsSchema,
  MAX_ACTIONS_PAGE,
  MAX_WORK_SUMMARY,
  MyWorkArgsSchema,
  NextWorkArgsSchema,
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

/** How many works wait for the agent, and how many it has. */
const queueOf = async (accountId: string, agent: Agent) => {
  const { waiting, withAgent } = await container
    .resolve<IAgentWorksRepository>(DI_TOKENS.AgentWorksRepository)
    .count({ accountId, agentId: agent.id });
  return { waiting, withYou: withAgent, paused: !agent.takesWork };
};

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

/**
 * Who the agents of the account are, what each may do, and the queue of the
 * one of the connection. An orchestrator reads the agents once and gives each
 * only the tools of the actions that are not `blocked`.
 */
export const AGENTS_TOOLS: WhatsAppTool[] = [
  {
    name: "agents_list",
    title: "List agents and policies",
    description:
      "Lists the account's agents and, for each action, the agent's mode: direct (done at once), approval (waits for the user) or blocked (refused), with the tools that perform it; hears lists what wakes the agent. Each agent connects through its own URL, /api/mcp/a/<key>.",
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
      "Reads one action you asked for, by the actionId a tool returned: its status, why it failed, and what happened to it. pending: waits for the user, until expiresAt. approved or executing: the user said yes and it is about to run or running, not done yet. executed: done. failed: it was tried and was not done. unconfirmed: it stopped midway and a person will say whether it was done. refused: with decisionReason, change what it says and ask again, the chat or the deal is still yours; without it, the user took them. expired: nobody answered in time. cancelled: you or the user called it off. blocked: your policy does not allow it. handoff_open until the user takes it (handoff_assumed) or it is closed and stays with you (handoff_closed). Call it to learn what the user decided instead of repeating the call.",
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
      "Lists what you did and asked for, newest first: only your own actions. By default the ones that are settled; with open true, the approvals and handoffs that still wait for the user and what was approved and is not done yet. For more, pass nextCursor as cursor.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        open: {
          type: "boolean",
          description:
            "true: what waits for the user or is running. false (default): everything else.",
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
    name: "actions_cancel",
    title: "Give up a request",
    description: `Calls off something of yours that still waits for the user: a request (pending), which is then never done, or a handoff nobody took (handoff_open), and the chat or the deal goes on with you. Use it when it makes no sense any more, or to ask again with other data. What was approved cannot be called off. A request nobody answers expires by itself after ${AI_ACTION_VALID_HOURS} hours.`,
    readOnly: false,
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
      const { status } = await container
        .resolve(CancelAiActionUseCase)
        .execute({ accountId: access.accountId, agentId: id, actionId });
      return plain({ actionId, status });
    },
  },
  {
    name: "my_work",
    title: "What is yours",
    description:
      "What you hold now: the chats you are the assignee of (most recent first), your open deals (longest in their stage first), your requests that wait for the user or are running (approvals and handoffs), and how many works your queue has (work_next takes the next one). Up to 50 of each; hasMore says there are more. Start a session here to pick up where you stopped.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    run: async (raw, { access, agent }) => {
      const connected = agentOf(agent);
      const { id } = connected;
      MyWorkArgsSchema.parse(raw ?? {});
      const { accountId } = access;
      const [queue, chats, deals, pending] = await Promise.all([
        queueOf(accountId, connected),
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
        queue,
        chats,
        deals,
        pending: {
          items: pending.items.map(forAgent),
          hasMore: pending.nextCursor !== null,
        },
      });
    },
  },
  {
    name: "work_next",
    title: "Take the next work",
    description:
      "Takes the next work of your queue: a subject (a deal, a contact, a chat, the answer to a request of yours, a mass operation) and what happened to it: eventTypes and the ids of the records say it at once, events has each one, in order. It is yours until reservedUntil, 10 minutes: call work_done when you finish, or it goes back to the queue. For agents without a webhook; with one, the works are sent to it. work null means there is nothing to take now: nextAt says when the next one is due, and paused that your queue is stopped.",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
    run: async (raw, { access, agent }) => {
      const connected = agentOf(agent);
      NextWorkArgsSchema.parse(raw ?? {});
      const next = await container
        .resolve(TakeNextWorkUseCase)
        .execute(connected, access.features);
      return untrusted(
        next.work
          ? { work: next.work, reservedUntil: next.reservedUntil }
          : { work: null, paused: next.isPaused, nextAt: next.nextAt },
      );
    },
  },
  {
    name: "work_done",
    title: "Finish a work",
    description:
      "Ends a work you took with work_next or got by webhook, with one sentence on what you did, which the user reads in your queue. Calling it again changes nothing.",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        workId: { type: "string", description: "The workId of the work." },
        summary: {
          type: "string",
          maxLength: MAX_WORK_SUMMARY,
          description: "What you did about it, in one sentence.",
        },
      },
      required: ["workId"],
      additionalProperties: false,
    },
    run: async (raw, { access, agent }) => {
      const { id } = agentOf(agent);
      const { workId, summary } = DoneWorkArgsSchema.parse(raw ?? {});
      await container.resolve(FinishAgentWorkUseCase).execute({
        accountId: access.accountId,
        agentId: id,
        workId,
        summary: summary ?? null,
      });
      return plain({ workId, status: "done" });
    },
  },
  {
    name: "work_list",
    title: "Your queue",
    description:
      "Lists your queue, newest first, without taking anything: what waits and what is with you, or, with finished true, what ended (done, no_answer, failed, discarded). For more, pass nextCursor as cursor.",
    readOnly: true,
    inputSchema: {
      type: "object",
      properties: {
        finished: {
          type: "boolean",
          description:
            "true: what ended. false (default): what waits or is with you.",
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
      const { finished, ...page } = ListWorksArgsSchema.parse(raw ?? {});
      return untrusted(
        await container.resolve(ListAgentWorksUseCase).execute({
          accountId: access.accountId,
          agentId: id,
          open: !finished,
          ...(access.features && { modules: access.features }),
          ...page,
        }),
      );
    },
  },
];
