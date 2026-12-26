import {
  DEVICE_ALERT_KINDS,
  DEVICE_EVENT_TYPES,
  DEVICE_STATUSES,
  INSTAGRAM_INTERACTION_KINDS,
  MESSAGE_STATUSES,
  OFFICIAL_DEVICE_STATUSES,
  STORED_MESSAGE_TYPES,
  type DeviceEventType,
} from "@pingo/shared-types";
import { z } from "zod";
import type { DeviceEvent } from "../repository/device-events-repository.interface";

const text = z.string();
const id = text.min(1);
const stored = {
  messageId: id,
  chatId: id,
  chatJid: text.nullable(),
  messageType: z.enum(STORED_MESSAGE_TYPES),
};
const outboxId = id.optional();
const reason = text.optional();
const code = z.number().optional();
const contracts = {
  "session.status": z.object({
    status: z.enum(DEVICE_STATUSES),
    reason,
    code,
    identifier: text.optional(),
  }),
  "official.status": z.object({
    status: z.enum(OFFICIAL_DEVICE_STATUSES),
    reason,
  }),
  "message.received": z.object(stored),
  "message.sent": z.object({
    ...stored,
    origin: z.enum(["phone", "pingo"]),
    outboxId,
  }),
  "message.status": z.object({
    outboxId: id,
    status: z.enum(MESSAGE_STATUSES),
    reason,
    messageType: z.literal("reaction").optional(),
    error: z
      .object({
        reason: id,
        code: z.number().nullable(),
        details: text.nullable(),
        action: z
          .enum([
            "choose_template",
            "sync_templates",
            "update_token",
            "open_device",
          ])
          .nullable(),
      })
      .optional(),
  }),
  "message.reaction": z.object({
    chatId: id,
    chatJid: text.nullable(),
    messageId: id.nullable(),
    targetWaMessageId: id,
    emoji: text,
    fromMe: z.boolean(),
    sender: text.nullable(),
    senderName: text.nullable(),
    outboxId,
  }),
  "message.updated": z.object({
    ...stored,
    change: z.enum(["edited", "deleted"]),
    outboxId,
  }),
  "device.alert": z.object({
    kind: z.enum(DEVICE_ALERT_KINDS),
    reason,
    code,
    until: id.optional(),
  }),
  "interaction.received": z.object({
    interactionId: id,
    kind: z.enum(INSTAGRAM_INTERACTION_KINDS),
    mediaId: text.nullable(),
    chatId: id.nullable(),
    messageId: id.nullable(),
  }),
  "chats.waiting": z.object({
    chats: z.number().int().nonnegative(),
    waitingSince: id,
    reason: z.enum(["chat_limit", "wait_time"]),
  }),
} satisfies Record<DeviceEventType, z.ZodTypeAny>;

export function deviceEventPayload(type: DeviceEventType, payload: unknown) {
  if (!DEVICE_EVENT_TYPES.includes(type)) return null;
  const result = contracts[type].safeParse(payload);
  return result.success ? result.data : null;
}

/** Never forward arbitrary JSON keys from the connector to updates or a hook. */
export function checkedDeviceEvent(event: DeviceEvent): DeviceEvent[] {
  const payload = deviceEventPayload(event.type, event.payload);
  return payload ? [{ ...event, payload } as DeviceEvent] : [];
}
