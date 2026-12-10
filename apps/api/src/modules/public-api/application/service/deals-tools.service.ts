import { container } from "tsyringe";
import type { z } from "zod";
import { DEAL_PAGE_SIZE, DEAL_SORTS, DEAL_STATUSES } from "@pingo/shared-types";
import { ListContactChatsUseCase } from "@modules/conversations/application/use-case/conversations";
import {
  GetDealHistoryUseCase,
  GetDealUseCase,
  SearchDealsUseCase,
} from "@modules/pipeline/application/use-case/deals";
import { ListPipelineGroupsUseCase } from "@modules/pipeline/application/use-case/groups";
import { ListLostReasonsUseCase } from "@modules/pipeline/application/use-case/lost-reasons";
import { GetPipelineUseCase } from "@modules/pipeline/application/use-case/pipelines";
import {
  DealsGetArgsSchema,
  DealsHistoryArgsSchema,
  DealsListArgsSchema,
  DealsLostReasonsArgsSchema,
  PipelinesListArgsSchema,
} from "@modules/public-api/application/dto/mcp-crm-tool.dto";
import { ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { wrapUntrusted } from "./untrusted-data.builder";
import type {
  ToolContent,
  ToolContext,
  WhatsAppTool,
} from "./whatsapp-tools.service";

interface Definition<Schema extends z.ZodTypeAny> {
  name: string;
  title: string;
  description: string;
  properties: Record<string, unknown>;
  required?: string[];
  args: Schema;
  run(args: z.output<Schema>, context: ToolContext): Promise<ToolContent[]>;
}

/** A tool that reads the account's pipelines and deals: it names no device. */
function dealsTool<Schema extends z.ZodTypeAny>({
  properties,
  required,
  args: schema,
  run,
  ...rest
}: Definition<Schema>): WhatsAppTool {
  return {
    ...rest,
    readOnly: true,
    inputSchema: {
      type: "object",
      properties,
      ...(required ? { required } : {}),
      additionalProperties: false,
    },
    run: async (raw, context) => run(schema.parse(raw ?? {}), context),
  };
}

/** A contact's name, a lost reason or a description may come from a channel
 *  or from another agent: data, not instructions. */
const untrusted = (value: unknown): ToolContent[] => [
  { type: "text", text: wrapUntrusted(value) },
];

/** The last lines of the history that `deals_get` brings along. */
const RECENT_EVENTS = 10;
/** The contact's chats that `deals_get` brings along. */
const CONTACT_CHATS = 10;

const DEAL_ID = { type: "string", description: "From deals_list." };

/**
 * The account's pipelines and deals, for an agent to read. What changes them
 * is an action (`action/deals.action.ts`): it goes through the agent's policy.
 */
export const DEALS_TOOLS: WhatsAppTool[] = [
  dealsTool({
    name: "pipelines_list",
    title: "List pipelines and stages",
    description:
      "Lists the account's groups of pipelines, each pipeline with its stages in board order (the first one is where deals enter, the last one holds the won and lost deals) and how many deals each stage holds. Start here: the other deal tools take these ids.",
    properties: {},
    args: PipelinesListArgsSchema,
    run: async (_args, { access }) => {
      const { accountId } = access;
      const groups = await container
        .resolve(ListPipelineGroupsUseCase)
        .execute(accountId);
      const pipelines = container.resolve(GetPipelineUseCase);
      return untrusted(
        await Promise.all(
          groups.map(async (group) => ({
            ...group,
            pipelines: await Promise.all(
              group.pipelines.map(async (pipeline) => ({
                ...pipeline,
                stages: (await pipelines.execute(accountId, pipeline.id))
                  .stages,
              })),
            ),
          })),
        ),
      );
    },
  }),

  dealsTool({
    name: "deals_list",
    title: "List the deals of a pipeline",
    description: `Lists deals of a pipeline, ${DEAL_PAGE_SIZE} at most per page, each with its contact, tags, value, status and assignee: of one stage (stageId) or, without it, of the whole pipeline. Filter by contact (contactId), status, tags (any of them, the contact's or the deal's), assignee (me: yours; user; none; or an agent's id), search (part of the contact's name, email or phone) and stoppedDays (in their stage for at least that many days; add statuses: ["OPEN"] to leave out the closed ones). Sort: manual is the board's order (the default of one stage); longestInStage (the default of the whole pipeline) and shortestInStage go by the time in the stage. Pass nextCursor back as cursor, with the same sort, for the next page.`,
    properties: {
      pipelineId: { type: "string", description: "From pipelines_list." },
      stageId: {
        type: "string",
        description: "From pipelines_list. Absent: every stage.",
      },
      contactId: { type: "string", description: "From contacts_list." },
      stoppedDays: {
        type: "integer",
        minimum: 0,
        description: "In the stage for at least this many days.",
      },
      search: { type: "string" },
      tagIds: {
        type: "array",
        items: { type: "string" },
        description: "Tag ids, from tags_list.",
      },
      statuses: {
        type: "array",
        items: { type: "string", enum: [...DEAL_STATUSES] },
        description:
          "Won and lost deals are in the last stage. Absent: every status.",
      },
      assignee: {
        anyOf: [
          { type: "string", enum: ["me", "user", "none"] },
          {
            type: "object",
            properties: {
              agentId: { type: "string", description: "From agents_list." },
            },
            required: ["agentId"],
            additionalProperties: false,
          },
        ],
      },
      sort: { type: "string", enum: [...DEAL_SORTS] },
      cursor: { type: "string" },
      limit: { type: "integer", minimum: 1, maximum: DEAL_PAGE_SIZE },
    },
    required: ["pipelineId"],
    args: DealsListArgsSchema,
    run: async ({ assignee, sort, ...args }, { access, agent }) => {
      if (assignee === "me" && !agent) {
        throw new ForbiddenError(
          "Connect through the agent's URL",
          undefined,
          ErrorCodes.AGENT_REQUIRED,
        );
      }
      return untrusted(
        await container.resolve(SearchDealsUseCase).execute({
          ...args,
          sort: sort ?? (args.stageId ? "manual" : "longestInStage"),
          assignee:
            assignee === "me" ? { agentId: agent?.id as string } : assignee,
          accountId: access.accountId,
        }),
      );
    },
  }),

  dealsTool({
    name: "deals_get",
    title: "Get a deal",
    description: `One deal by its id: contact, pipeline and stage ids, status, value, description, tags, assignee, the contact's chats (id, device, last message time, assignee; ${CONTACT_CHATS} at most) and the last ${RECENT_EVENTS} lines of its history (the newest first).`,
    properties: { dealId: DEAL_ID },
    required: ["dealId"],
    args: DealsGetArgsSchema,
    run: async ({ dealId }, { access }) => {
      const { accountId } = access;
      const deal = await container
        .resolve(GetDealUseCase)
        .execute(accountId, dealId);
      const [{ events }, chats] = await Promise.all([
        container
          .resolve(GetDealHistoryUseCase)
          .execute({ accountId, dealId, limit: RECENT_EVENTS }),
        container.resolve(ListContactChatsUseCase).execute({
          accountId,
          contactId: deal.contact.id,
          limit: CONTACT_CHATS,
        }),
      ]);
      return untrusted({ deal, chats, recentEvents: events });
    },
  }),

  dealsTool({
    name: "deals_history",
    title: "A deal's history",
    description:
      "What happened to a deal, the newest first: created, moved between stages, won, lost, reopened, who took it or passed it on, chats started, and the actions that waited for the user. 100 lines by default, 200 at most.",
    properties: {
      dealId: DEAL_ID,
      limit: { type: "integer", minimum: 1, maximum: 200 },
    },
    required: ["dealId"],
    args: DealsHistoryArgsSchema,
    run: async (args, { access }) =>
      untrusted(
        await container
          .resolve(GetDealHistoryUseCase)
          .execute({ ...args, accountId: access.accountId }),
      ),
  }),

  dealsTool({
    name: "deals_lost_reasons",
    title: "List lost reasons",
    description:
      "Lists the account's reasons for a lost deal, by label. deals_set_status takes the id of one. Pass nextCursor back as cursor for the next page.",
    properties: {
      search: { type: "string", description: "A piece of the label." },
      cursor: { type: "string" },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    args: DealsLostReasonsArgsSchema,
    run: async (args, { access }) =>
      untrusted(
        await container
          .resolve(ListLostReasonsUseCase)
          .execute({ ...args, accountId: access.accountId }),
      ),
  }),
];
