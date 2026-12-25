import { described } from "./described-answer";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { vi } from "vitest";
import type { AiActionKind, AiActionMode } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ApiAccess } from "@modules/account/domain/entity/api-token.entity";
import { RunAgentActionUseCase } from "@modules/ai-actions/application/use-case/actions";
import { DescribeAgentsUseCase } from "@modules/ai-actions/application/use-case/agents";
import { setupActions } from "@modules/ai-actions/test/actions-harness";
import { InMemoryAgentsRepository } from "@modules/ai-actions/test/in-memory-agents.repository";
import { ListTagsUseCase } from "@modules/contacts/application/use-case/tags";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import {
  DisconnectDeviceUseCase,
  ListDeviceGroupsUseCase,
  ListDevicesUseCase,
  UpdateDeviceWebhooksUseCase,
} from "@modules/devices/application/use-case/devices";
import { FakeWhatsAppGateway } from "@modules/devices/test/fake-whatsapp.gateway";
import { InMemoryDevicesRepository } from "@modules/devices/test/in-memory-devices.repository";
import {
  CancelEmailCampaignUseCase,
  GetEmailCampaignUseCase,
  GetEmailQuotaUseCase,
  ListEmailCampaignRecipientsUseCase,
  ListEmailCampaignsUseCase,
  PauseEmailCampaignUseCase,
  PreviewEmailAudienceUseCase,
  ResumeEmailCampaignUseCase,
  ScheduleEmailCampaignUseCase,
  StartEmailCampaignUseCase,
} from "@modules/email-marketing/application/use-case/campaigns";
import { CreateEmailCampaignUseCase } from "@modules/email-marketing/application/use-case/campaigns/create-email-campaign.use-case";
import {
  CreateEmailTemplateUseCase,
  DeleteEmailTemplateUseCase,
  GetEmailTemplateUseCase,
  ListEmailTemplatesUseCase,
  SendTestEmailTemplateUseCase,
  UpdateEmailTemplateUseCase,
} from "@modules/email-marketing/application/use-case/templates";
import {
  ACCOUNT,
  emailCampaignWorld,
} from "@modules/email-marketing/test/email-campaign-world";
import { ListPipelineGroupsUseCase } from "@modules/pipeline/application/use-case/groups";
import { GetPipelineUseCase } from "@modules/pipeline/application/use-case/pipelines";
import { pipelineWorld } from "@modules/pipeline/test/pipeline-world";
import {
  type AgentAction,
  runApprovedAction,
  toTool,
} from "@modules/public-api/application/action/agent-action";
import { AccountLanguageService } from "@modules/public-api/application/service/account-language.service";
import type { ToolContent } from "@modules/public-api/application/service/tool-answer";
import type { WhatsAppTool } from "@modules/public-api/application/service/whatsapp-tools.service";
import { makeUser } from "@modules/user/test/user.factory";
import type { TemplateImportService } from "@modules/whatsapp-official/application/service/template-import.service";
import {
  ListAccountTemplatesUseCase,
  SyncAccountTemplatesUseCase,
} from "@modules/whatsapp-official/application/use-case/templates";
import { mockMessageTemplatesRepository } from "@modules/whatsapp-official/test/mock-official.repositories";
import { makeSync } from "@modules/whatsapp-official/test/official.factory";
import { makeOfficialContext } from "@modules/whatsapp-official/test/official.sut";
import { i18n } from "@shared/i18n";
import {
  fakeContentCipher,
  mockLoggerProvider,
  mockUserRepository,
} from "@test/mocks";

export { ACCOUNT };

/** The account's user: who a test e-mail goes to. */
export const USER_EMAIL = "dona@clinica.com";

const i18nReady = (): Promise<void> =>
  new Promise((resolve) => {
    if (i18n.isInitialized) resolve();
    else i18n.on("initialized", () => resolve());
  });

export const textOf = (content: ToolContent[]): string =>
  content[0]?.type === "text" ? content[0].text : "";

/** What a tool answered, out of the block that marks it as untrusted. */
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
 * The e-mail marketing, the devices, the official templates and Ações da IA
 * in memory, with every use case the e-mail and channels tools resolve put in
 * `instances` (what the spec's mocked `container.resolve` reads). Account
 * `account-1` has an e-mail connection, one template, an agent `sdr-bot` and
 * the texts of `actions.json` in pt-BR.
 */
export async function channelsWorld(instances: Map<unknown, unknown>) {
  await i18nReady();
  const ai = setupActions();
  const email = emailCampaignWorld();
  const { templates, campaigns, connections, audience, sendQueue, provider } =
    email;
  const logger = mockLoggerProvider();
  const users = mockUserRepository();
  const user = makeUser({
    id: "user-1",
    accountId: ACCOUNT,
    email: USER_EMAIL,
  });
  users.findAccountUserId.mockResolvedValue(user.id);
  users.findById.mockResolvedValue(user);

  const devices = new InMemoryDevicesRepository();
  const gateway = new FakeWhatsAppGateway();
  const official = makeOfficialContext();
  official.accounts.listAccounts.mockResolvedValue([]);
  const waTemplates = mockMessageTemplatesRepository();
  const imports = {
    import: vi.fn<TemplateImportService["import"]>(async () =>
      makeSync({ savedTemplates: 3 }),
    ),
  };

  const tags = new InMemoryTagsRepository();
  const pipeline = pipelineWorld();
  const agents = new InMemoryAgentsRepository();
  let agent = agents.seed({ accountId: ACCOUNT, key: "sdr-bot", name: "SDR" });

  instances.clear();
  instances
    .set(RunAgentActionUseCase, ai.run)
    .set(AccountLanguageService, {
      translator: async () => (key: string, params?: object) =>
        i18n.t(`actions:${key}`, { lng: "pt-BR", ...params }),
    })
    .set(DI_TOKENS.UserRepository, users)
    .set(CreateEmailCampaignUseCase, email.create)
    .set(
      GetEmailCampaignUseCase,
      new GetEmailCampaignUseCase(campaigns, connections, templates, audience),
    )
    .set(GetEmailQuotaUseCase, new GetEmailQuotaUseCase(campaigns, connections))
    .set(ListEmailCampaignsUseCase, new ListEmailCampaignsUseCase(campaigns))
    .set(
      ListEmailCampaignRecipientsUseCase,
      new ListEmailCampaignRecipientsUseCase(campaigns, audience),
    )
    .set(
      PreviewEmailAudienceUseCase,
      new PreviewEmailAudienceUseCase(
        campaigns,
        connections,
        audience,
        templates,
      ),
    )
    .set(
      StartEmailCampaignUseCase,
      new StartEmailCampaignUseCase(
        campaigns,
        templates,
        connections,
        sendQueue,
      ),
    )
    .set(
      ScheduleEmailCampaignUseCase,
      new ScheduleEmailCampaignUseCase(
        campaigns,
        templates,
        connections,
        sendQueue,
      ),
    )
    .set(PauseEmailCampaignUseCase, new PauseEmailCampaignUseCase(campaigns))
    .set(
      ResumeEmailCampaignUseCase,
      new ResumeEmailCampaignUseCase(campaigns, connections, sendQueue),
    )
    .set(CancelEmailCampaignUseCase, new CancelEmailCampaignUseCase(campaigns))
    .set(CreateEmailTemplateUseCase, new CreateEmailTemplateUseCase(templates))
    .set(UpdateEmailTemplateUseCase, new UpdateEmailTemplateUseCase(templates))
    .set(DeleteEmailTemplateUseCase, new DeleteEmailTemplateUseCase(templates))
    .set(GetEmailTemplateUseCase, new GetEmailTemplateUseCase(templates))
    .set(ListEmailTemplatesUseCase, new ListEmailTemplatesUseCase(templates))
    .set(
      SendTestEmailTemplateUseCase,
      new SendTestEmailTemplateUseCase(
        templates,
        connections,
        users,
        provider,
        logger,
      ),
    )
    .set(ListDevicesUseCase, new ListDevicesUseCase(devices))
    .set(ListDeviceGroupsUseCase, new ListDeviceGroupsUseCase(devices, gateway))
    .set(DisconnectDeviceUseCase, new DisconnectDeviceUseCase(devices, gateway))
    .set(
      UpdateDeviceWebhooksUseCase,
      new UpdateDeviceWebhooksUseCase(devices, fakeContentCipher(), logger),
    )
    .set(
      SyncAccountTemplatesUseCase,
      new SyncAccountTemplatesUseCase(
        official.official,
        official.accounts,
        imports as unknown as TemplateImportService,
      ),
    )
    .set(
      ListAccountTemplatesUseCase,
      new ListAccountTemplatesUseCase(official.accounts, waTemplates),
    )
    .set(ListTagsUseCase, new ListTagsUseCase(tags))
    .set(
      ListPipelineGroupsUseCase,
      new ListPipelineGroupsUseCase(pipeline.groups, pipeline.pipelines),
    )
    .set(
      GetPipelineUseCase,
      new GetPipelineUseCase(
        pipeline.groups,
        pipeline.pipelines,
        pipeline.stages,
      ),
    )
    .set(DescribeAgentsUseCase, new DescribeAgentsUseCase(agents));

  const access: ApiAccess = {
    tokenId: "t",
    accountId: ACCOUNT,
    agentAccess: "all",
    agentIds: [],
  };
  const { signal } = new AbortController();

  return {
    ai,
    email,
    users,
    logger,
    devices,
    gateway,
    official,
    waTemplates,
    imports,
    tags,
    pipeline,
    agents,
    access,
    get agent() {
      return agent;
    },
    /** An unofficial device of the account, with a real id. */
    seedDevice(overrides: Parameters<typeof devices.seed>[0] = {}) {
      return devices.seed({
        id: randomUUID(),
        accountId: ACCOUNT,
        name: "Recepção",
        identifier: "5548991023381",
        status: "CONNECTED",
        ...overrides,
      });
    },
    /** An official device of the account, and the WABA it sends for. */
    seedOfficial(overrides: Parameters<typeof devices.seedOfficial>[0] = {}) {
      const device = devices.seedOfficial({
        id: randomUUID(),
        accountId: ACCOUNT,
        name: "Oficial",
        ...overrides,
      });
      official.accounts.listAccounts.mockResolvedValue([
        {
          officialAccountId: "official-account-1",
          wabaId: "100",
          deviceIds: [device.id],
        },
      ]);
      return device;
    },
    /** What the agent's policy says about some actions; the rest keep the
     *  catalog's default. */
    policy(modes: Partial<Record<AiActionKind, AiActionMode>>) {
      agent = agents.seed({
        id: agent.id,
        accountId: ACCOUNT,
        key: "sdr-bot",
        name: "SDR",
        policy: modes,
      });
    },
    /** Calls a tool as the agent. */
    call(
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

export type ChannelsWorld = Awaited<ReturnType<typeof channelsWorld>>;

/** The keys of some groups of `actions.json` in a language, flat. */
export function actionTextKeys(language: string, groups: string[]): string[] {
  const keysOf = (value: unknown, prefix = ""): string[] =>
    value && typeof value === "object"
      ? Object.entries(value).flatMap(([key, item]) =>
          keysOf(item, `${prefix}${key}.`),
        )
      : [prefix];
  const file = path.join(
    __dirname,
    `../../../shared/i18n/locales/${language}/actions.json`,
  );
  const all = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
  return keysOf(
    Object.fromEntries(groups.map((group) => [group, all[group]])),
  ).sort();
}
