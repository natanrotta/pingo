import { BulkOperations } from "@modules/bulk/application/bulk-operations";
import {
  ADDS,
  REMOVES,
  SETS,
} from "@modules/public-api/application/service/tool-hints";
import { setCustomFields } from "./custom-field-values.action";
import { linkFieldTemplate } from "./custom-fields.action";
import { container } from "tsyringe";
import {
  DEAL_STATUSES,
  MAX_CONTACTS_PER_BATCH,
  MAX_CUSTOM_STAGES,
  MAX_DEAL_NOTE_LENGTH,
  PIPELINE_EMOJIS,
  TAG_COLORS,
  TAG_MATCHES,
  type AiActionKind,
  type DealCardDTO,
  type PipelineDetailDTO,
} from "@pingo/shared-types";
import type { z } from "zod";
import { DI_TOKENS } from "@core/container/tokens";
import type { ActionDescription } from "@modules/ai-actions/domain/value-object/action-description";
import { OpenHandoffUseCase } from "@modules/ai-actions/application/use-case/actions";
import { agentNotFound } from "@modules/ai-actions/application/use-case/agents/agent-settings";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import {
  contactNotFound,
  tagNotFound,
} from "@modules/contacts/application/service/contact-errors";
import { GetContactUseCase } from "@modules/contacts/application/use-case/contacts";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import {
  AddDealNoteUseCase,
  AssignDealUseCase,
  ClaimDealForAgentUseCase,
  CreateDealUseCase,
  DeleteDealUseCase,
  GetDealUseCase,
  isDealOf,
  MoveDealUseCase,
  SetDealTagsUseCase,
  UpdateDealStatusUseCase,
  UpdateDealUseCase,
} from "@modules/pipeline/application/use-case/deals";
import { CreatePipelineGroupUseCase } from "@modules/pipeline/application/use-case/groups";
import {
  CreatePipelineUseCase,
  GetPipelineUseCase,
  SavePipelineStagesUseCase,
} from "@modules/pipeline/application/use-case/pipelines";
import type { ILostReasonsRepository } from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import {
  dealOfSomeoneElse,
  dealStatusStageMismatch,
  lostReasonNotFound,
  pipelineGroupNotFound,
  pipelineStageNotFound,
} from "@modules/pipeline/domain/value-object/pipeline-errors";
import {
  DealsAssignArgsSchema,
  DealsClaimArgsSchema,
  DealsCreateArgsSchema,
  DealsDeleteArgsSchema,
  DealsImportArgsSchema,
  DealsMoveArgsSchema,
  DealsNotesAddArgsSchema,
  DealsSetStatusArgsSchema,
  DealsUpdateArgsSchema,
  PipelineGroupsCreateArgsSchema,
  PipelinesCreateArgsSchema,
  PipelinesSaveStagesArgsSchema,
} from "@modules/public-api/application/dto/mcp-crm-tool.dto";
import type { Translate } from "@modules/public-api/application/service/account-language.service";
import { ConflictError, ForbiddenError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { bodyOf, fields, list, names, text } from "./action-body";
import {
  type ActionContext,
  type ActionPlan,
  type AgentAction,
  defineAction,
} from "./agent-action";

const DEAL_ID = { type: "string", description: "From deals_list." };
const PIPELINE_ID = { type: "string", description: "From pipelines_list." };
const STAGE_ID = {
  type: "string",
  description: "A stage of the pipeline, from pipelines_list.",
};
const TAG_IDS = {
  type: "array",
  items: { type: "string" },
  description: "Tag ids, from tags_list.",
};
const VALUE_CENTS = {
  type: ["integer", "null"],
  minimum: 0,
  description: "What the deal is worth, in cents. null clears it.",
};
type Stage = PipelineDetailDTO["stages"][number];

const dealOf = (accountId: string, dealId: string): Promise<DealCardDTO> =>
  container.resolve(GetDealUseCase).execute(accountId, dealId);

const pipelineOf = (
  accountId: string,
  pipelineId: string,
): Promise<PipelineDetailDTO> =>
  container.resolve(GetPipelineUseCase).execute(accountId, pipelineId);

/** A stage of the pipeline a deal can be open in: never Concluído, where only
 *  won and lost deals are. */
function openStage(detail: PipelineDetailDTO, stageId: string): Stage {
  const stage = detail.stages.find(({ id }) => id === stageId);
  if (!stage) throw pipelineStageNotFound();
  if (stage.kind === "EXIT") throw dealStatusStageMismatch();
  return stage;
}

const stageName = (detail: PipelineDetailDTO, stageId: string): string =>
  detail.stages.find(({ id }) => id === stageId)?.name ?? "";

async function tagLabels(
  accountId: string,
  tagIds: string[] | undefined,
): Promise<string | undefined> {
  if (tagIds === undefined) return undefined;
  const tags = await container
    .resolve<ITagsRepository>(DI_TOKENS.TagsRepository)
    .findByIds(accountId, tagIds);
  if (tags.length !== tagIds.length) throw tagNotFound();
  return tags.map(({ label }) => label).join(", ");
}

/** Cents as a plain amount: the account's currency is not kept anywhere. */
const amount = (cents: number | null | undefined): string | undefined =>
  cents === null || cents === undefined ? undefined : (cents / 100).toFixed(2);

/** What every action about one deal says it is about. */
const about = (deal: DealCardDTO) => ({
  dealId: deal.id,
  contactId: deal.contact.id,
  pipelineId: deal.pipelineId,
  target: { type: "deal" as const, label: deal.contact.name },
  itemCount: 1,
});

/** The deal as a person knows it: whose, where and how it is. */
const card = (t: Translate, deal: DealCardDTO, detail: PipelineDetailDTO) =>
  fields(
    [t("deals.field.contact"), deal.contact.name],
    [t("deals.field.pipeline"), detail.pipeline.name],
    [t("deals.field.stage"), stageName(detail, deal.stageId)],
    [t("deals.field.status"), t(`deals.status.${deal.status}`)],
    [t("deals.field.value"), amount(deal.valueCents)],
  );

/** The deal a call is about and the pipeline it is in, read now. */
async function dealAndPipeline(accountId: string, dealId: string) {
  const deal = await dealOf(accountId, dealId);
  return { deal, detail: await pipelineOf(accountId, deal.pipelineId) };
}

const STATUS_KIND = {
  WON: "win_deal",
  LOST: "lose_deal",
  OPEN: "reopen_deal",
} as const satisfies Record<(typeof DEAL_STATUSES)[number], AiActionKind>;

const STATUS_TEXT = { WON: "win", LOST: "lose", OPEN: "reopen" } as const;

type AssignArgs = z.output<typeof DealsAssignArgsSchema>;

async function agentByKey(accountId: string, key: string): Promise<Agent> {
  const agent = await container
    .resolve<IAgentsRepository>(DI_TOKENS.AgentsRepository)
    .findByKey(accountId, key);
  if (!agent) throw agentNotFound();
  if (!agent.active) {
    throw new ForbiddenError(
      "This agent is turned off",
      undefined,
      ErrorCodes.AGENT_INACTIVE,
    );
  }
  return agent;
}

async function assignPlan(
  { dealId, to, agentKey }: AssignArgs,
  { accountId, t }: ActionContext,
): Promise<ActionPlan> {
  const { deal, detail } = await dealAndPipeline(accountId, dealId);
  const summary =
    to === "agent"
      ? t("deals.assign.toAgent", {
          agent: (await agentByKey(accountId, agentKey as string)).name,
        })
      : t(to === "user" ? "deals.assign.toUser" : "deals.assign.toNobody");
  return {
    ...about(deal),
    kind: "deal_owner",
    title: t("deals.assign.title"),
    summary,
    body: bodyOf(
      card(t, deal, detail),
      fields(
        [
          t("deals.field.from"),
          deal.assignee?.name ?? t("deals.assign.nobody"),
        ],
        [t("deals.field.to"), summary],
      ),
    ),
  };
}

/** Deals, pipelines and their stages. */
export const DEALS_ACTIONS: readonly AgentAction[] = [
  linkFieldTemplate("deal"),
  setCustomFields("deal"),
  defineAction({
    name: "deals_create",
    hints: ADDS,
    title: "Create a deal",
    description:
      "Puts a contact into a pipeline as a new open deal, at the top of the stage picked (any stage but the last one, where only won and lost deals are). A contact may have more than one deal in a pipeline: check deals_list first. The deal is yours: you become its assignee.",
    properties: {
      pipelineId: PIPELINE_ID,
      stageId: STAGE_ID,
      contactId: { type: "string", description: "From contacts_list." },
      tagIds: TAG_IDS,
      valueCents: VALUE_CENTS,
    },
    required: ["pipelineId", "stageId", "contactId"],
    args: DealsCreateArgsSchema,
    plan: async (args, { accountId, t }) => {
      const [contact, detail] = await Promise.all([
        container.resolve(GetContactUseCase).execute(accountId, args.contactId),
        pipelineOf(accountId, args.pipelineId),
      ]);
      const stage = openStage(detail, args.stageId);
      return {
        kind: "create_deal",
        title: t("deals.create.title"),
        summary: `${detail.pipeline.name} › ${stage.name}`,
        target: { type: "deal", label: contact.name },
        contactId: contact.id,
        pipelineId: detail.pipeline.id,
        itemCount: 1,
        body: bodyOf(
          fields(
            [t("deals.field.contact"), contact.name],
            [t("deals.field.pipeline"), detail.pipeline.name],
            [t("deals.field.stage"), stage.name],
            [t("deals.field.value"), amount(args.valueCents)],
            [t("deals.field.tags"), await tagLabels(accountId, args.tagIds)],
          ),
        ),
      };
    },
    execute: async (args, { accountId, agentId, origin }) => {
      const created = await container.resolve(CreateDealUseCase).execute({
        ...args,
        accountId,
        origin,
        status: "OPEN",
        // Who makes a deal works it.
        assignee: { type: "agent", agentId },
      });
      return dealOf(accountId, created.id);
    },
  }),

  defineAction({
    name: "deals_claim",
    hints: SETS,
    title: "Take a deal",
    description:
      "Makes you the assignee of a deal that is with nobody (deals_list with assignee: none lists them). You write only in deals that are yours, so take one before you move, edit or close it. A deal that is with the user or with another agent is refused (AGENT_NOT_ASSIGNEE): it can only be passed to you.",
    properties: { dealId: DEAL_ID },
    required: ["dealId"],
    args: DealsClaimArgsSchema,
    plan: async ({ dealId }, { accountId, agentId, t }) => {
      const { deal, detail } = await dealAndPipeline(accountId, dealId);
      if (isDealOf(deal, agentId)) {
        throw new ConflictError("This deal is already yours");
      }
      if (deal.assignee) throw dealOfSomeoneElse();
      return {
        ...about(deal),
        kind: "claim_deal",
        title: t("deals.claim.title"),
        summary: `${detail.pipeline.name} › ${stageName(detail, deal.stageId)}`,
        body: bodyOf(card(t, deal, detail)),
      };
    },
    execute: async ({ dealId }, { accountId, agentId, origin }) => {
      await container
        .resolve(ClaimDealForAgentUseCase)
        .execute({ accountId, dealId, agentId, origin });
      return dealOf(accountId, dealId);
    },
  }),

  defineAction({
    name: "deals_import",
    hints: ADDS,
    title: "Bring contacts into a pipeline",
    description: `Makes a new open deal for each contact, at the top of the stage picked: the contacts of contactIds, or the oldest ${MAX_CONTACTS_PER_BATCH} a filter of the base matches (send one of the two). A contact that already has a deal there gets one more. The deals are left with nobody: take the ones you will work with deals_claim. Returns an operation id for bulk_operations_get.`,
    properties: {
      pipelineId: PIPELINE_ID,
      stageId: STAGE_ID,
      contactIds: {
        type: "array",
        minItems: 1,
        maxItems: MAX_CONTACTS_PER_BATCH,
        items: { type: "string" },
      },
      filter: {
        type: "object",
        properties: {
          search: { type: "string" },
          tagIds: TAG_IDS,
          tagMatch: { type: "string", enum: [...TAG_MATCHES] },
        },
        additionalProperties: false,
      },
    },
    required: ["pipelineId", "stageId"],
    args: DealsImportArgsSchema,
    plan: async ({ pipelineId, stageId, contactIds, filter }, context) => {
      const { accountId, t } = context;
      const detail = await pipelineOf(accountId, pipelineId);
      const stage = openStage(detail, stageId);
      // The same read the import makes: who it would bring in now.
      const contacts = await container
        .resolve<IContactsRepository>(DI_TOKENS.ContactsRepository)
        .findAudience(
          accountId,
          contactIds
            ? { contactIds }
            : {
                search: filter?.search || undefined,
                tagIds: filter?.tagIds?.length ? filter.tagIds : undefined,
                tagMatch: filter?.tagMatch ?? "any",
              },
          MAX_CONTACTS_PER_BATCH,
        );
      if (contacts.length === 0) throw contactNotFound();
      const count = t("contacts.count", { count: contacts.length });
      return {
        kind: "import_deals",
        title: t("deals.import.title"),
        summary: t("deals.import.summary", {
          contacts: count,
          pipeline: detail.pipeline.name,
          stage: stage.name,
        }),
        target: { type: "pipeline", label: detail.pipeline.name },
        pipelineId,
        itemCount: contacts.length,
        // A filter is answered now: an approval brings in who it shows.
        frozenArgs: {
          pipelineId,
          stageId,
          contactIds: contacts.map(({ id }) => id),
        },
        body: bodyOf(
          fields(
            [t("deals.field.pipeline"), detail.pipeline.name],
            [t("deals.field.stage"), stage.name],
            [t("deals.field.contacts"), count],
            [t("deals.field.search"), filter?.search],
            [t("deals.field.tags"), await tagLabels(accountId, filter?.tagIds)],
          ),
          names(
            t,
            contacts.map(({ name }) => name),
          ),
        ),
      };
    },
    execute: (
      { pipelineId, stageId, contactIds, filter },
      { accountId, agentId, origin },
    ) =>
      container
        .resolve(BulkOperations)
        .importDeals(
          { accountId, agentId, aiActionId: origin.aiActionId },
          pipelineId,
          contactIds
            ? { stageId, contactIds }
            : { stageId, filter: filter ?? { tagMatch: "any" } },
        ),
  }),

  defineAction({
    name: "deals_move",
    hints: SETS,
    title: "Move a deal to another stage",
    description:
      "Moves an open deal to the top of another stage of its pipeline (not the last one: won and lost are deals_set_status). Send fromStageId, the stage you saw it in, so that a deal someone moved meanwhile is left where it is.",
    properties: {
      dealId: DEAL_ID,
      stageId: STAGE_ID,
      fromStageId: {
        type: "string",
        description: "The stage the deal is in, as you read it.",
      },
    },
    required: ["dealId", "stageId"],
    args: DealsMoveArgsSchema,
    plan: async ({ dealId, stageId, fromStageId }, { accountId, t }) => {
      const { deal, detail } = await dealAndPipeline(accountId, dealId);
      if (deal.status !== "OPEN") {
        throw new ConflictError(
          "A won or lost deal does not move: reopen it with deals_set_status",
        );
      }
      const to = openStage(detail, stageId);
      if (fromStageId !== undefined && deal.stageId !== fromStageId) {
        throw new ConflictError("The deal is no longer in that stage");
      }
      if (deal.stageId === to.id) {
        throw new ConflictError("The deal is already in this stage");
      }
      const from = stageName(detail, deal.stageId);
      return {
        ...about(deal),
        kind: "move_deal",
        title: t("deals.move.title"),
        summary: `${from} → ${to.name}`,
        body: bodyOf(
          card(t, deal, detail),
          fields([t("deals.field.from"), from], [t("deals.field.to"), to.name]),
        ),
      };
    },
    execute: ({ dealId, stageId }, { accountId, origin }) =>
      container
        .resolve(MoveDealUseCase)
        .execute({ accountId, id: dealId, origin, stageId }),
  }),

  defineAction({
    name: "deals_set_status",
    hints: SETS,
    title: "Win, lose or reopen a deal",
    description:
      "WON or LOST closes an open deal (it goes to the last stage); OPEN reopens a closed one in the stage it closed from. A lost deal takes one of the account's reasons: lostReasonId, from deals_lost_reasons. To turn a won deal into a lost one, reopen it first.",
    properties: {
      dealId: DEAL_ID,
      status: { type: "string", enum: [...DEAL_STATUSES] },
      lostReasonId: {
        type: "string",
        description: "With LOST only. From deals_lost_reasons.",
      },
    },
    required: ["dealId", "status"],
    args: DealsSetStatusArgsSchema,
    plan: async ({ dealId, status, lostReasonId }, { accountId, t }) => {
      const { deal, detail } = await dealAndPipeline(accountId, dealId);
      if (status === "OPEN" && deal.status === "OPEN") {
        throw new ConflictError("The deal is already open");
      }
      if (status !== "OPEN" && deal.status !== "OPEN") {
        throw new ConflictError(
          "The deal is closed already: reopen it before closing it again",
        );
      }
      const reason = lostReasonId
        ? await container
            .resolve<ILostReasonsRepository>(DI_TOKENS.LostReasonsRepository)
            .findById(accountId, lostReasonId)
        : null;
      if (lostReasonId && !reason) throw lostReasonNotFound();
      const name = STATUS_TEXT[status];
      return {
        ...about(deal),
        kind: STATUS_KIND[status],
        title: t(`deals.${name}.title`),
        summary: reason
          ? t("deals.lose.summary", { reason: reason.label })
          : `${t(`deals.status.${deal.status}`)} → ${t(`deals.status.${status}`)}`,
        body: bodyOf(
          card(t, deal, detail),
          fields(
            [t("deals.field.to"), t(`deals.status.${status}`)],
            [t("deals.field.lostReason"), reason?.label],
          ),
        ),
      };
    },
    execute: ({ dealId, status, lostReasonId }, { accountId, origin }) =>
      container
        .resolve(UpdateDealStatusUseCase)
        .execute({ accountId, id: dealId, origin, status, lostReasonId }),
  }),

  defineAction({
    name: "deals_delete",
    hints: REMOVES,
    title: "Remove a deal from its pipeline",
    description:
      "Takes a deal out of its pipeline for good. The contact and its chats stay.",
    properties: { dealId: DEAL_ID },
    required: ["dealId"],
    args: DealsDeleteArgsSchema,
    plan: async ({ dealId }, { accountId, t }) => {
      const { deal, detail } = await dealAndPipeline(accountId, dealId);
      return {
        ...about(deal),
        kind: "remove_deal",
        title: t("deals.delete.title"),
        summary: `${detail.pipeline.name} › ${stageName(detail, deal.stageId)}`,
        body: bodyOf(card(t, deal, detail), text(t("deals.delete.warning"))),
      };
    },
    execute: async ({ dealId }, { accountId, origin }) => {
      await container
        .resolve(DeleteDealUseCase)
        .execute({ accountId, id: dealId, origin });
      return { deleted: true };
    },
  }),

  defineAction({
    name: "deals_assign",
    hints: SETS,
    title: "Pass a deal on",
    description:
      "Gives a deal of yours to another agent (to: agent, with agentKey from agents_list), to the account's user (to: user) or to nobody (to: nobody). To the user it is a handoff: the deal stays with you until the user takes it, and waits in their pending list. The other agent is woken when it hears deal.assigned (agents_list shows what each one hears).",
    properties: {
      dealId: DEAL_ID,
      to: { type: "string", enum: ["agent", "user", "nobody"] },
      agentKey: {
        type: "string",
        description: "With to: agent. The agent's id, as in its URL.",
      },
    },
    required: ["dealId", "to"],
    args: DealsAssignArgsSchema,
    plan: assignPlan,
    execute: async (args, context) => {
      const { accountId, origin } = context;
      const { dealId, to, agentKey } = args;
      if (to === "user") {
        // A handoff never waits for an approval: `unruled` takes it first.
        throw new ConflictError(
          "A handoff to the user is not an action to approve",
          undefined,
          ErrorCodes.BAD_REQUEST,
        );
      }
      const assignee =
        to === "agent"
          ? {
              type: "agent" as const,
              agentId: (await agentByKey(accountId, agentKey as string)).id,
            }
          : null;
      return {
        assignee: await container
          .resolve(AssignDealUseCase)
          .execute({ accountId, dealId, assignee, origin }),
      };
    },
    // An agent can always pass its work on to the user, whatever its policy
    // says about giving deals to others: it is a handoff, not an action.
    unruled: async (raw, call) => {
      if ((raw as { to?: unknown } | null)?.to !== "user") return null;
      const args = DealsAssignArgsSchema.parse(raw);
      // The same words the action shows: one deal, one reading of it.
      const description: ActionDescription = await assignPlan(args, call);
      const opened = await container.resolve(OpenHandoffUseCase).execute({
        accountId: call.accountId,
        agent: call.agent,
        tokenId: call.tokenId,
        description,
        reason: call.reason,
        args: { tool: "deals_assign", args },
        work: call.work,
      });
      return [
        {
          type: "text",
          text: JSON.stringify({
            status: "handoff_open",
            actionId: opened.actionId,
            message: call.t("deals.assign.handoffAnswer"),
          }),
        },
      ];
    },
  }),

  defineAction({
    name: "deals_update",
    hints: SETS,
    title: "Edit a deal",
    description:
      "Updates the value or tags of a deal. Omitted fields stay unchanged. Set valueCents to null to clear it. tagIds is the whole set of the deal's tags (the contact's tags are not touched).",
    properties: {
      dealId: DEAL_ID,
      valueCents: VALUE_CENTS,
      tagIds: {
        ...TAG_IDS,
        description: "Tag ids, from tags_list. The whole set.",
      },
    },
    required: ["dealId"],
    args: DealsUpdateArgsSchema,
    plan: async ({ dealId, valueCents, tagIds }, context) => {
      const { accountId, t } = context;
      const { deal, detail } = await dealAndPipeline(accountId, dealId);
      const empty = t("contacts.field.empty");
      const change = (
        label: string,
        before: string | undefined,
        after: string | undefined,
        sent: boolean,
      ): [string, string | undefined] => [
        label,
        sent ? `${before || empty} → ${after || empty}` : undefined,
      ];
      return {
        ...about(deal),
        kind: "edit_deal",
        title: t("deals.update.title"),
        summary: `${detail.pipeline.name} › ${stageName(detail, deal.stageId)}`,
        body: bodyOf(
          card(t, deal, detail),
          fields(
            change(
              t("deals.field.value"),
              amount(deal.valueCents),
              amount(valueCents),
              valueCents !== undefined,
            ),
            change(
              t("deals.field.tags"),
              deal.dealTags.map(({ label }) => label).join(", "),
              await tagLabels(accountId, tagIds),
              tagIds !== undefined,
            ),
          ),
        ),
      };
    },
    execute: async ({ dealId, valueCents, tagIds }, { accountId, origin }) => {
      if (valueCents !== undefined) {
        await container
          .resolve(UpdateDealUseCase)
          .execute({ accountId, id: dealId, origin, valueCents });
      }
      if (tagIds !== undefined) {
        await container
          .resolve(SetDealTagsUseCase)
          .execute({ accountId, id: dealId, origin, tagIds });
      }
      return dealOf(accountId, dealId);
    },
  }),

  defineAction({
    name: "deals_notes_add",
    hints: ADDS,
    title: "Write a note in a deal",
    description: `Writes a note in a deal of yours, in plain text (at most ${MAX_DEAL_NOTE_LENGTH} characters), for the members and the other agents to read: what the person wants, what was agreed, what comes next. It is shown in the deal's history with your name and is never edited nor deleted: to correct one, write another. The person of the deal does not see it.`,
    properties: {
      dealId: DEAL_ID,
      text: { type: "string", maxLength: MAX_DEAL_NOTE_LENGTH },
    },
    required: ["dealId", "text"],
    args: DealsNotesAddArgsSchema,
    plan: async ({ dealId, text }, { accountId, t }) => {
      const { deal, detail } = await dealAndPipeline(accountId, dealId);
      return {
        ...about(deal),
        kind: "deal_note",
        title: t("deals.note.title"),
        summary: `${detail.pipeline.name} › ${stageName(detail, deal.stageId)}`,
        body: bodyOf(
          card(t, deal, detail),
          fields([t("deals.field.note"), text]),
        ),
      };
    },
    execute: ({ dealId, text }, { accountId, origin }) =>
      container
        .resolve(AddDealNoteUseCase)
        .execute({ accountId, dealId, text, origin }),
  }),

  defineAction({
    name: "pipelines_save_stages",
    hints: REMOVES,
    title: "Edit a pipeline's stages",
    description: `Saves every stage between the first and the last one of a pipeline, in the order sent (at most ${MAX_CUSTOM_STAGES}): a stage with its id is kept (renamed, recolored, reordered), one without id is created, and one left out is DELETED, its deals going back to the first stage. Read pipelines_list right before, send every stage you want to keep, and send expectedStageIds (recommended): the ids of the stages you read, so that a stage someone created meanwhile is not deleted by your save.`,
    properties: {
      pipelineId: PIPELINE_ID,
      expectedStageIds: {
        type: "array",
        items: { type: "string" },
        description:
          "The ids of the pipeline's stages as you read them in pipelines_list. The save is refused when they changed since.",
      },
      stages: {
        type: "array",
        maxItems: MAX_CUSTOM_STAGES,
        items: {
          type: "object",
          properties: {
            id: {
              type: "string",
              description: "Of a stage that exists. Absent: a new stage.",
            },
            name: { type: "string" },
            color: { type: "string", enum: [...TAG_COLORS] },
          },
          required: ["name", "color"],
          additionalProperties: false,
        },
      },
    },
    required: ["pipelineId", "stages"],
    args: PipelinesSaveStagesArgsSchema,
    plan: async (
      { pipelineId, stages, expectedStageIds },
      { accountId, t },
    ) => {
      const detail = await pipelineOf(accountId, pipelineId);
      const custom = detail.stages.filter(({ kind }) => kind === "CUSTOM");
      if (expectedStageIds) {
        // The two fixed stages never change: only the ones between count.
        const fixed = new Set(
          detail.stages.flatMap(({ id, kind }) =>
            kind === "CUSTOM" ? [] : [id],
          ),
        );
        const seen = new Set(expectedStageIds.filter((id) => !fixed.has(id)));
        if (
          seen.size !== custom.length ||
          custom.some(({ id }) => !seen.has(id))
        ) {
          throw new ConflictError(
            "The pipeline's stages changed since you read them: read pipelines_list again",
          );
        }
      }
      const kept = new Set(stages.flatMap(({ id }) => (id ? [id] : [])));
      // A stage that is gone, or of another pipeline: not what was read.
      for (const id of kept) {
        if (!custom.some((stage) => stage.id === id)) {
          throw pipelineStageNotFound();
        }
      }
      const removed = custom.filter(({ id }) => !kept.has(id));
      const moved = removed.reduce((sum, stage) => sum + stage.dealCount, 0);
      const first = detail.stages.find(({ kind }) => kind === "ENTRY");
      const last = detail.stages.find(({ kind }) => kind === "EXIT");
      return {
        kind: "edit_stages",
        title: t("deals.stages.title"),
        summary: detail.pipeline.name,
        target: { type: "pipeline", label: detail.pipeline.name },
        pipelineId,
        itemCount: moved,
        body: bodyOf(
          text(t("deals.stages.after")),
          list([
            ...(first ? [first.name] : []),
            ...stages.map(({ name }) => name),
            ...(last ? [last.name] : []),
          ]),
          text(removed.length > 0 ? t("deals.stages.removed") : null),
          list(
            removed.map(
              ({ name, dealCount }) =>
                `${name} (${t("deals.count", { count: dealCount })})`,
            ),
          ),
        ),
      };
    },
    execute: ({ pipelineId, stages }, { accountId, origin }) =>
      container
        .resolve(SavePipelineStagesUseCase)
        .execute({ accountId, id: pipelineId, origin, stages }),
  }),

  defineAction({
    name: "pipelines_create",
    hints: ADDS,
    title: "Create a pipeline",
    description:
      "Creates a pipeline (an origin of deals), born with its first and last stages; add the ones between with pipelines_save_stages. Without groupId it goes to the default group.",
    properties: {
      name: { type: "string" },
      groupId: {
        type: "string",
        description: "A group of pipelines, from pipelines_list.",
      },
    },
    required: ["name"],
    args: PipelinesCreateArgsSchema,
    plan: async ({ name, groupId }, { accountId, t }) => {
      const group = groupId
        ? await container
            .resolve<IPipelineGroupsRepository>(
              DI_TOKENS.PipelineGroupsRepository,
            )
            .findById(accountId, groupId)
        : null;
      if (groupId && !group) throw pipelineGroupNotFound();
      return {
        kind: "create_pipe",
        title: t("deals.pipelineCreate.title"),
        summary: name,
        target: { type: "pipeline", label: name },
        body: bodyOf(
          fields(
            [t("deals.field.name"), name],
            [t("deals.field.group"), group?.name],
          ),
        ),
      };
    },
    execute: (args, { accountId }) =>
      container.resolve(CreatePipelineUseCase).execute({ ...args, accountId }),
  }),

  defineAction({
    name: "pipeline_groups_create",
    hints: ADDS,
    title: "Create a group of pipelines",
    description:
      "Creates a group that pipelines are filed under, with a color and an emoji.",
    properties: {
      name: { type: "string" },
      color: { type: "string", enum: [...TAG_COLORS] },
      emoji: { type: "string", enum: [...PIPELINE_EMOJIS] },
    },
    required: ["name", "color", "emoji"],
    args: PipelineGroupsCreateArgsSchema,
    plan: async ({ name, color, emoji }, { t }) => ({
      kind: "create_pipe",
      title: t("deals.groupCreate.title"),
      summary: `${emoji} ${name}`,
      target: { type: "pipeline", label: name },
      body: bodyOf(
        fields(
          [t("deals.field.name"), name],
          [t("deals.field.emoji"), emoji],
          [t("deals.field.color"), color],
        ),
      ),
    }),
    execute: (args, { accountId }) =>
      container
        .resolve(CreatePipelineGroupUseCase)
        .execute({ ...args, accountId }),
  }),
];
