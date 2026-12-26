import {
  BulkOperations,
  describe as operationDetails,
  type Command,
} from "@modules/bulk/application/bulk-operations";
import { described } from "./described-answer";
import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { availableCapacity } from "@test/work-capacity";
import type { ApiAccess } from "@modules/account/domain/entity/api-token.entity";
import {
  FindWorkCallUseCase,
  OpenHandoffUseCase,
  RunAgentActionUseCase,
} from "@modules/ai-actions/application/use-case/actions";
import { setupActions } from "@modules/ai-actions/test/actions-harness";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { DI_TOKENS } from "@core/container/tokens";
import {
  BulkContactsUseCase,
  CreateContactUseCase,
  GetContactUseCase,
  ImportContactsUseCase,
  ListContactsUseCase,
  UpdateContactUseCase,
} from "@modules/contacts/application/use-case/contacts";
import {
  CreateTagUseCase,
  DeleteTagUseCase,
  ListTagsUseCase,
  UpdateTagUseCase,
} from "@modules/contacts/application/use-case/tags";
import { ListContactChatsUseCase } from "@modules/conversations/application/use-case/conversations";
import { InMemoryConversationsRepository } from "@modules/conversations/test/in-memory-conversations.repository";
import { InMemoryContactsRepository } from "@modules/contacts/test/in-memory-contacts.repository";
import {
  GetRecordCustomFieldsUseCase,
  SaveCustomFieldValuesUseCase,
} from "@modules/custom-fields/application/use-case/records";
import { InMemoryRecordCustomFieldsRepository } from "@modules/custom-fields/test/in-memory-record-custom-fields.repository";
import { InMemoryCustomFieldTemplatesRepository } from "@modules/custom-fields/test/in-memory-custom-field-templates.repository";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import {
  AddDealNoteUseCase,
  AssignDealUseCase,
  ClaimDealForAgentUseCase,
  CreateDealUseCase,
  DeleteDealUseCase,
  GetDealHistoryUseCase,
  GetDealUseCase,
  ImportDealsUseCase,
  ListContactDealsUseCase,
  ListDealNotesUseCase,
  RequireDealOfAgentUseCase,
  MoveDealUseCase,
  SearchDealsUseCase,
  SetDealTagsUseCase,
  UpdateDealStatusUseCase,
  UpdateDealUseCase,
} from "@modules/pipeline/application/use-case/deals";
import {
  CreatePipelineGroupUseCase,
  ListPipelineGroupsUseCase,
} from "@modules/pipeline/application/use-case/groups";
import { ListLostReasonsUseCase } from "@modules/pipeline/application/use-case/lost-reasons";
import {
  CreatePipelineUseCase,
  GetPipelineUseCase,
  SavePipelineStagesUseCase,
} from "@modules/pipeline/application/use-case/pipelines";
import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { InMemoryAccountEventsRepository } from "@modules/activity/test/in-memory-account-events.repository";
import { InMemoryDealNotesRepository } from "@modules/pipeline/test/in-memory-deal-notes.repository";
import { InMemoryLostReasonsRepository } from "@modules/pipeline/test/in-memory-lost-reasons.repository";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import {
  type AgentAction,
  runApprovedAction,
  toTool,
} from "@modules/public-api/application/action/agent-action";
import { AccountLanguageService } from "@modules/public-api/application/service/account-language.service";
import type { ToolContent } from "@modules/public-api/application/service/tool-answer";
import type { WhatsAppTool } from "@modules/public-api/application/service/whatsapp-tools.service";
import { i18n } from "@shared/i18n";
import type { AiActionKind, AiActionMode } from "@pingo/shared-types";

export const ACCOUNT = "a";

const i18nReady = (): Promise<void> =>
  new Promise((resolve) => {
    if (i18n.isInitialized) resolve();
    else i18n.on("initialized", () => resolve());
  });

export const textOf = (content: ToolContent[]): string =>
  content[0]?.type === "text" ? content[0].text : "";

/** What a tool answered, out of the block that marks it as untrusted (or
 *  as it is, when the tool answers plain JSON). */
export const dataOf = <T = Record<string, unknown>>(
  content: ToolContent[],
): T => {
  const text = textOf(content);
  const wrapped = /<whatsapp-data-\w+>\n([\s\S]*)\n<\/whatsapp-data-\w+>/.exec(
    text,
  );
  return JSON.parse(wrapped?.[1] ?? text) as T;
};

/**
 * The contacts, the pipeline and Ações da IA in memory, with every use case
 * the CRM tools resolve put in `instances` (what the spec's mocked
 * `container.resolve` reads). One origin "Inbound" of account "a", an agent
 * `sdr-bot`, and the texts of `actions.json` in pt-BR.
 */
export async function crmWorld(instances: Map<unknown, unknown>) {
  await i18nReady();
  const ai = setupActions();
  const board = await boardWorld();
  const { groups, pipelines, stages, deals } = board;
  const tags = new InMemoryTagsRepository();
  const contacts = new InMemoryContactsRepository(tags);
  const reasons = new InMemoryLostReasonsRepository();
  const templates = new InMemoryCustomFieldTemplatesRepository();
  const records = new InMemoryRecordCustomFieldsRepository(templates);
  const agents = new InMemoryAgentsRepository();
  const events = new InMemoryAccountEventsRepository();
  const notes = new InMemoryDealNotesRepository();
  const conversations = new InMemoryConversationsRepository(ACCOUNT);
  const recorder = fakeDealHistory();
  const { history } = recorder;

  const seedAgent = (key: string, overrides = {}) => {
    const agent = agents.seed({
      accountId: ACCOUNT,
      key,
      name: key,
      ...overrides,
    });
    deals.agents.set(agent.id, { accountId: ACCOUNT, name: key, color: 0 });
    return agent;
  };
  let agent = seedAgent("sdr-bot");

  /** A contact of the base, known to the pipeline too. */
  const seedContact = async (name: string, email?: string) => {
    const contact = await contacts.create({
      accountId: ACCOUNT,
      name,
      nameSource: "USER",
      email: email ?? `${name.toLowerCase().replace(/\W+/g, ".")}@x.com`,
      phone: null,
      tagIds: [],
      source: "MANUAL",
      origin: SYSTEM_ORIGIN,
    });
    deals.addContact({ id: contact.id, name });
    records.addRecord({ kind: "contact", accountId: ACCOUNT, id: contact.id });
    return contact;
  };

  const pending: Command[] = [];
  const bulk = new BulkOperations({ submit: vi.fn(), get: vi.fn() }, contacts);
  vi.spyOn(bulk, "submit").mockImplementation(async (owner, command) => {
    expect(owner.accountId).toBe(ACCOUNT);
    expect(owner).toHaveProperty("agentId", agent.id);
    pending.push(command);
    return {
      id: String(pending.length),
      ...operationDetails(command),
      status: "queued",
      processed: 0,
      failed: 0,
      attempts: 0,
      createdAt: new Date().toISOString(),
      finishedAt: null,
      retryAt: null,
      fromAgent: true,
    };
  });
  instances.clear();
  instances.set(BulkOperations, bulk);
  instances
    .set(RunAgentActionUseCase, ai.run)
    .set(FindWorkCallUseCase, ai.findWorkCall)
    .set(OpenHandoffUseCase, ai.handoff)
    .set(
      GetRecordCustomFieldsUseCase,
      new GetRecordCustomFieldsUseCase(records),
    )
    .set(
      SaveCustomFieldValuesUseCase,
      new SaveCustomFieldValuesUseCase(records),
    )
    .set(AccountLanguageService, {
      translator: async () => (key: string, params?: object) =>
        i18n.t(`actions:${key}`, { lng: "pt-BR", ...params }),
    })
    .set(DI_TOKENS.ContactsRepository, contacts)
    .set(DI_TOKENS.TagsRepository, tags)
    .set(DI_TOKENS.LostReasonsRepository, reasons)
    .set(DI_TOKENS.AgentsRepository, agents)
    .set(DI_TOKENS.PipelineGroupsRepository, groups)
    .set(
      CreateContactUseCase,
      new CreateContactUseCase(contacts, tags, templates),
    )
    .set(UpdateContactUseCase, new UpdateContactUseCase(contacts, tags))
    .set(GetContactUseCase, new GetContactUseCase(contacts))
    .set(ListContactsUseCase, new ListContactsUseCase(contacts))
    .set(
      ImportContactsUseCase,
      new ImportContactsUseCase(availableCapacity, contacts, tags),
    )
    .set(BulkContactsUseCase, new BulkContactsUseCase(contacts, tags))
    .set(ListTagsUseCase, new ListTagsUseCase(tags))
    .set(CreateTagUseCase, new CreateTagUseCase(tags))
    .set(UpdateTagUseCase, new UpdateTagUseCase(tags))
    .set(DeleteTagUseCase, new DeleteTagUseCase(tags))
    .set(
      CreateDealUseCase,
      new CreateDealUseCase(
        deals,
        tags,
        reasons,
        pipelines,
        stages,
        history,
        templates,
      ),
    )
    .set(
      ImportDealsUseCase,
      new ImportDealsUseCase(
        availableCapacity,
        deals,
        contacts,
        pipelines,
        stages,
        history,
      ),
    )
    .set(MoveDealUseCase, new MoveDealUseCase(deals, stages, history))
    .set(
      UpdateDealStatusUseCase,
      new UpdateDealStatusUseCase(deals, reasons, stages, history),
    )
    .set(
      DeleteDealUseCase,
      new DeleteDealUseCase(deals, pipelines, stages, history),
    )
    .set(UpdateDealUseCase, new UpdateDealUseCase(deals, history))
    .set(SetDealTagsUseCase, new SetDealTagsUseCase(deals, tags, history))
    .set(
      AssignDealUseCase,
      new AssignDealUseCase(deals, agents, history, ai.close),
    )
    .set(ClaimDealForAgentUseCase, new ClaimDealForAgentUseCase(deals, history))
    .set(GetDealUseCase, new GetDealUseCase(deals))
    .set(GetDealHistoryUseCase, new GetDealHistoryUseCase(deals, events, notes))
    .set(AddDealNoteUseCase, new AddDealNoteUseCase(deals, notes, history))
    .set(ListDealNotesUseCase, new ListDealNotesUseCase(notes))
    .set(SearchDealsUseCase, new SearchDealsUseCase(stages, deals))
    .set(ListContactDealsUseCase, new ListContactDealsUseCase(deals))
    .set(ListContactChatsUseCase, new ListContactChatsUseCase(conversations))
    .set(
      ListPipelineGroupsUseCase,
      new ListPipelineGroupsUseCase(groups, pipelines),
    )
    .set(ListLostReasonsUseCase, new ListLostReasonsUseCase(reasons))
    .set(GetPipelineUseCase, new GetPipelineUseCase(groups, pipelines, stages))
    .set(
      SavePipelineStagesUseCase,
      new SavePipelineStagesUseCase(groups, pipelines, stages),
    )
    .set(CreatePipelineUseCase, new CreatePipelineUseCase(groups, pipelines))
    .set(CreatePipelineGroupUseCase, new CreatePipelineGroupUseCase(groups));

  const access: ApiAccess = {
    tokenId: "t",
    accountId: ACCOUNT,
    agentAccess: "all",
    agentIds: [],
  };
  const { signal } = new AbortController();
  // A deal has fields of its own, whoever made it.
  const createDeal = deals.create.bind(deals);
  // Whose a deal is, is read from the deals here, as `public-api` does.
  const owned = new RequireDealOfAgentUseCase(deals);
  ai.work.requireDeal = (accountId, dealId, agentId) =>
    owned.execute({ accountId, dealId, agentId });
  deals.create = async (...args) => {
    const deal = await createDeal(...args);
    if (deal) {
      records.addRecord({ kind: "deal", accountId: ACCOUNT, id: deal.id });
    }
    return deal;
  };

  return {
    ...board,
    pending,
    ai,
    tags,
    contacts,
    reasons,
    agents,
    events,
    notes,
    conversations,
    recorder,
    /** The custom fields, and the templates they come from. */
    templates,
    records,
    access,
    seedAgent,
    seedContact,
    get agent() {
      return agent;
    },
    /** What the agent's policy says about some actions; the rest keep the
     *  catalog's default. */
    policy(modes: Partial<Record<AiActionKind, AiActionMode>>) {
      agent = seedAgent("sdr-bot", { id: agent.id, policy: modes });
    },
    /** Calls a tool as the agent, and reads the JSON it answers. */
    async call(
      tools: readonly (AgentAction | WhatsAppTool)[],
      name: string,
      args: unknown,
    ): Promise<ToolContent[]> {
      const found = tools.find((tool) => tool.name === name);
      if (!found) throw new Error(`No tool ${name}`);
      const tool = "plan" in found ? toTool(found) : found;
      return described(tool).run(args, { access, agent, signal });
    },
    /** The user said yes to the pending action: it runs as the runner asks. */
    approve(actions: readonly AgentAction[], actionId: string) {
      const row = ai.actions.rows.find(({ id }) => id === actionId);
      if (!row) throw new Error(`No action ${actionId}`);
      return runApprovedAction(actions, {
        accountId: ACCOUNT,
        agentId: agent.id,
        kind: row.kind as AiActionKind,
        args: row.args,
        requestedAt: row.createdAt,
        origin: {
          actor: { type: "agent", agentId: agent.id },
          source: "mcp",
          aiActionId: actionId,
        },
      });
    },
    /** The last line of the history of Ações da IA. */
    lastAction() {
      return ai.actions.rows.at(-1);
    },
  };
}

export type CrmWorld = Awaited<ReturnType<typeof crmWorld>>;
