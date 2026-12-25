import {
  REMOVES,
  SETS,
} from "@modules/public-api/application/service/tool-hints";
import { container } from "tsyringe";
import {
  DEVICE_WEBHOOK_HOOKS,
  type DeviceResponseDTO,
  type DeviceType,
  WAITING_LIMITS,
  type WaitingSettings,
} from "@pingo/shared-types";
import {
  DisconnectDeviceUseCase,
  UpdateDeviceWebhooksUseCase,
} from "@modules/devices/application/use-case/devices";
import {
  DeviceArgsSchema,
  DevicesUpdateWebhooksArgsSchema,
  TemplatesSyncArgsSchema,
} from "@modules/public-api/application/dto/mcp-channels-tool.dto";
import type { Translate } from "@modules/public-api/application/service/account-language.service";
import { pickDevice } from "@modules/public-api/application/service/whatsapp-tools.service";
import { SyncAccountTemplatesUseCase } from "@modules/whatsapp-official/application/use-case/templates";
import { BadRequestError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { bodyOf, fields } from "./action-body";
import { type AgentAction, defineAction } from "./agent-action";

const DEVICE_ID = { type: "string", description: "From devices_list." };
const WEBHOOK_URL = {
  type: ["string", "null"],
  description: "An https URL (port 443, or 1024 and up); null clears it.",
};
const WAITING_KEYS = Object.keys(WAITING_LIMITS) as (keyof WaitingSettings)[];

/** The account's device, of the type the action is for. */
async function deviceOf(
  accountId: string,
  deviceId: string,
  type?: DeviceType,
): Promise<DeviceResponseDTO> {
  const device = await pickDevice({ accountId }, deviceId);
  if (type && device.type !== type) {
    throw new BadRequestError(
      "This device is of another type",
      { type: device.type },
      ErrorCodes.DEVICE_TYPE_MISMATCH,
    );
  }
  return device;
}

const deviceFields = (device: DeviceResponseDTO, t: Translate) =>
  [
    [t("channels.field.device"), device.name],
    [t("channels.field.number"), device.identifier],
    [t("channels.field.status"), device.status],
  ] satisfies [string, string | null][];

export function templateSyncAction(dependencies: {
  find: (
    accountId: string,
    id: string,
    type: DeviceType,
  ) => Promise<Pick<DeviceResponseDTO, "name">>;
  sync: (
    accountId: string,
    id: string | null,
  ) => ReturnType<SyncAccountTemplatesUseCase["execute"]>;
}): AgentAction {
  return defineAction({
    name: "templates_sync",
    hints: { ...SETS, openWorld: true },
    title: "Sync WhatsApp templates",
    description:
      "Imports the WhatsApp templates again from Meta: of the account of one official device, or of every one. Use it when templates_list misses a template that was just created or approved. Returns how the import ended (sync: status, savedTemplates, errorReason), or sync null when the account has no official device.",
    properties: {
      deviceId: {
        type: "string",
        description: "An official device, from devices_list. Absent: all.",
      },
    },
    args: TemplatesSyncArgsSchema,
    plan: async ({ deviceId }, { accountId, t }) => {
      const device =
        deviceId === undefined
          ? null
          : await dependencies.find(accountId, deviceId, "WHATSAPP_OFFICIAL");
      const label = device?.name ?? t("channels.everyOfficial");
      return {
        kind: "sync_wa_templates",
        title: t("channels.title.syncTemplates"),
        summary: label,
        target: device ? { type: "device", label: device.name } : null,
        body: bodyOf(fields([t("channels.field.device"), label])),
      };
    },
    execute: async ({ deviceId }, { accountId }) => ({
      sync: await dependencies.sync(accountId, deviceId ?? null),
    }),
  });
}
/** Devices, their templates and webhooks. */
export const CHANNELS_ACTIONS: readonly AgentAction[] = [
  templateSyncAction({
    find: deviceOf,
    sync: (accountId, id) =>
      container.resolve(SyncAccountTemplatesUseCase).execute(accountId, id),
  }),
  defineAction({
    name: "devices_disconnect",
    hints: { ...REMOVES, openWorld: true },
    title: "Disconnect a device",
    description:
      "Disconnects a WHATSAPP number (the unofficial kind): it stops receiving and sending until the user connects it again in the dashboard. The pairing is kept, so no QR code is needed then. It always waits for the user's approval. There is no tool to connect it back.",
    properties: { deviceId: DEVICE_ID },
    required: ["deviceId"],
    args: DeviceArgsSchema,
    plan: async ({ deviceId }, { accountId, t }) => {
      const device = await deviceOf(accountId, deviceId, "WHATSAPP");
      return {
        kind: "disconnect_device",
        title: t("channels.title.disconnect"),
        summary: device.name,
        target: { type: "device", label: device.name },
        body: bodyOf(fields(...deviceFields(device, t))),
      };
    },
    execute: ({ deviceId }, { accountId }) =>
      container.resolve(DisconnectDeviceUseCase).execute(accountId, deviceId),
  }),

  defineAction({
    name: "devices_update_webhooks",
    hints: REMOVES,
    title: "Change a device's webhooks",
    description: `Changes where a device's events are sent: one URL per event (${DEVICE_WEBHOOK_HOOKS.join(", ")}; a type of device has only some of them) and, for onWaiting, when it fires (waiting). Only what is sent changes; null clears a URL. It always waits for the user's approval, who sees the old and the new URL. The secrets that sign the webhooks are not set here and are never returned.`,
    properties: {
      deviceId: DEVICE_ID,
      ...Object.fromEntries(
        DEVICE_WEBHOOK_HOOKS.map((hook) => [hook, WEBHOOK_URL]),
      ),
      waiting: {
        type: "object",
        description:
          "When onWaiting fires: this many chats with new messages, or a message waiting this many minutes; and how many messages of each chat it carries.",
        properties: Object.fromEntries(
          WAITING_KEYS.map((key) => [
            key,
            {
              type: "integer",
              minimum: WAITING_LIMITS[key].min,
              maximum: WAITING_LIMITS[key].max,
            },
          ]),
        ),
        additionalProperties: false,
      },
    },
    required: ["deviceId"],
    args: DevicesUpdateWebhooksArgsSchema,
    plan: async ({ deviceId, waiting, ...urls }, { accountId, t }) => {
      const device = await deviceOf(accountId, deviceId);
      const none = t("channels.noUrl");
      return {
        kind: "webhooks",
        title: t("channels.title.webhooks"),
        summary: device.name,
        target: { type: "device", label: device.name },
        body: bodyOf(
          fields(
            [t("channels.field.device"), device.name],
            ...DEVICE_WEBHOOK_HOOKS.flatMap((hook) =>
              urls[hook] === undefined
                ? []
                : [
                    [
                      t(`channels.hook.${hook}`),
                      `${device.webhooks[hook] ?? none} → ${urls[hook] ?? none}`,
                    ] satisfies [string, string],
                  ],
            ),
            ...WAITING_KEYS.flatMap((key) =>
              waiting?.[key] === undefined
                ? []
                : [
                    [
                      t(`channels.waiting.${key}`),
                      `${device.waiting[key]} → ${waiting[key]}`,
                    ] satisfies [string, string],
                  ],
            ),
          ),
        ),
      };
    },
    execute: async ({ deviceId, ...changes }, { accountId, agentId }) => {
      await container
        .resolve(UpdateDeviceWebhooksUseCase)
        // Who changed it, for the log: the use case has no agent of its own.
        .execute(accountId, deviceId, changes, `agent:${agentId}`);
      // The device's settings are not an agent's to read back.
      return { deviceId, changed: Object.keys(changes) };
    },
  }),
];
