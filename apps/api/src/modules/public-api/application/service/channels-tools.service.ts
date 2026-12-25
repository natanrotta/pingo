import { accountOverviewOutput } from "./agent-outputs";
import {
  devicesListGroupsOutput,
  devicesListOutput,
  templatesListOutput,
} from "./channel-outputs";
import { READS } from "@modules/public-api/application/service/tool-hints";
import { container } from "tsyringe";
import type {
  AccountTemplateDTO,
  DeviceResponseDTO,
} from "@pingo/shared-types";
import { DescribeAgentsUseCase } from "@modules/ai-actions/application/use-case/agents";
import { ListTagsUseCase } from "@modules/contacts/application/use-case/tags";
import {
  ListDeviceGroupsUseCase,
  ListDevicesUseCase,
} from "@modules/devices/application/use-case/devices";
import { ListPipelineGroupsUseCase } from "@modules/pipeline/application/use-case/groups";
import { GetPipelineUseCase } from "@modules/pipeline/application/use-case/pipelines";
import {
  DeviceArgsSchema,
  NoArgsSchema,
  TemplatesListArgsSchema,
} from "@modules/public-api/application/dto/mcp-channels-tool.dto";
import { ListAccountTemplatesUseCase } from "@modules/whatsapp-official/application/use-case/templates";
import { readTool } from "./read-tool.builder";
import { untrusted } from "./tool-answer";
import type { WhatsAppTool } from "./whatsapp-tools.service";

/** The most of each list the overview carries: it is a map of the account,
 *  and each list has its own tool. */
const OVERVIEW_LIMIT = 50;

/** A device as an agent reads it: which one it is and whether it works. Its
 *  settings (webhook URLs, what signs them, tokens) stay out. */
export const deviceSummary = (device: DeviceResponseDTO) => ({
  deviceId: device.id,
  type: device.type,
  name: device.name,
  phone: device.identifier,
  status: device.status,
  statusReason: device.statusReason,
  statusChangedAt: device.statusChangedAt,
  ...(device.type === "WHATSAPP" && {
    lastConnectedAt: device.lastConnectedAt,
  }),
});

const templateSummary = (template: AccountTemplateDTO) => ({
  id: template.id,
  name: template.name,
  language: template.language,
  category: template.category,
  status: template.status,
  canSend: template.canSend,
});

const capped = <Item>(items: Item[]) => ({
  total: items.length,
  items: items.slice(0, OVERVIEW_LIMIT),
});

/** The account's pipelines by group, each with its stages in order. */
async function pipelinesOf(accountId: string) {
  const groups = await container
    .resolve(ListPipelineGroupsUseCase)
    .execute(accountId);
  const ids = groups
    .flatMap(({ pipelines }) => pipelines.map(({ id }) => id))
    .slice(0, OVERVIEW_LIMIT);
  const details = await Promise.all(
    ids.map((id) =>
      container.resolve(GetPipelineUseCase).execute(accountId, id),
    ),
  );
  const stagesOf = new Map(
    details.map(({ pipeline, stages }) => [pipeline.id, stages]),
  );
  return groups.map((group) => ({
    id: group.id,
    name: group.name,
    pipelines: group.pipelines.map((pipeline) => ({
      id: pipeline.id,
      name: pipeline.name,
      dealCount: pipeline.dealCount,
      // Past the limit only the count is known: pipelines_list has the rest.
      stageCount: pipeline.stageCount,
      stages: stagesOf.get(pipeline.id)?.map((stage) => ({
        id: stage.id,
        name: stage.name,
        kind: stage.kind,
        dealCount: stage.dealCount,
      })),
    })),
  }));
}

/**
 * What an agent reads of the channels and of the account as a whole. A
 * device's settings and secrets are never part of an answer.
 */
export const CHANNELS_TOOLS: WhatsAppTool[] = [
  readTool({
    name: "account_overview",
    hints: READS,
    output: accountOverviewOutput,
    title: "Account overview",
    description: `A map of the account in one call: its devices and whether each works, the pipelines by group with their stages, the tags, the WhatsApp templates and the agents. Start here to learn the ids the other tools take. Tags and templates come up to ${OVERVIEW_LIMIT} each, with the total: tags_list and templates_list have them all.`,
    properties: {},
    args: NoArgsSchema,
    run: async (_args, { access: { accountId } }) => {
      const [devices, pipelineGroups, tags, templates, agents] =
        await Promise.all([
          container.resolve(ListDevicesUseCase).execute(accountId),
          pipelinesOf(accountId),
          container.resolve(ListTagsUseCase).execute(accountId),
          container
            .resolve(ListAccountTemplatesUseCase)
            .execute(accountId, null),
          container.resolve(DescribeAgentsUseCase).execute(accountId),
        ]);
      return untrusted({
        devices: devices.map(deviceSummary),
        pipelineGroups,
        tags: capped(
          tags.map(({ id, label, contactCount }) => ({
            id,
            label,
            contactCount,
          })),
        ),
        whatsappTemplates: capped(templates.templates.map(templateSummary)),
        agents: agents.map(({ id, key, name, active }) => ({
          id,
          key,
          name,
          active,
        })),
      });
    },
  }),

  readTool({
    name: "devices_list",
    hints: READS,
    output: devicesListOutput,
    title: "List devices",
    description:
      "Lists the account's devices (WhatsApp numbers, official WhatsApp numbers and Instagram accounts) with their connection status and since when. A WHATSAPP device works when CONNECTED; an official one and an Instagram account, when ACTIVE. statusReason says why one does not.",
    properties: {},
    args: NoArgsSchema,
    run: async (_args, { access }) =>
      untrusted(
        (
          await container.resolve(ListDevicesUseCase).execute(access.accountId)
        ).map(deviceSummary),
      ),
  }),

  readTool({
    name: "devices_list_groups",
    hints: { ...READS, openWorld: true },
    output: devicesListGroupsOutput,
    title: "List a device's groups",
    description:
      "Lists the WhatsApp groups a number is in (jid and name), asked live: the device must be a WHATSAPP one and connected. Use the jid to send to the group.",
    properties: {
      deviceId: { type: "string", description: "From devices_list." },
    },
    required: ["deviceId"],
    args: DeviceArgsSchema,
    run: async ({ deviceId }, { access }) =>
      untrusted(
        await container
          .resolve(ListDeviceGroupsUseCase)
          .execute(access.accountId, deviceId),
      ),
  }),

  readTool({
    name: "templates_list",
    hints: READS,
    output: templatesListOutput,
    title: "List WhatsApp templates",
    description:
      "Lists the WhatsApp templates of the account's official numbers, or of one of them: name, language, category, status, the texts with their variables as they are ({{1}}) and variables (what a send has to fill in: key, component, label, example). Only one with canSend true can be sent, by the devices in deviceIds. sync says how the last import from Meta ended; templates_sync imports again.",
    properties: {
      deviceId: {
        type: "string",
        description: "An official device, from devices_list. Absent: all.",
      },
    },
    args: TemplatesListArgsSchema,
    run: async ({ deviceId }, { access }) => {
      const { templates, truncated, sync } = await container
        .resolve(ListAccountTemplatesUseCase)
        .execute(access.accountId, deviceId ?? null);
      return untrusted({
        templates: templates.map((template) => ({
          ...templateSummary(template),
          header: template.header,
          headerMedia: template.headerMedia,
          body: template.body,
          footer: template.footer,
          buttons: template.buttons,
          variables: template.variables,
          deviceIds: template.deviceIds,
        })),
        truncated,
        sync,
      });
    },
  }),
];
