import {
  ACCOUNT_EVENT_TYPES,
  CONTACT_SOURCES,
  STORED_MESSAGE_TYPES,
  DEVICE_TYPES,
  type AccountEventType,
} from "@pingo/shared-types";
import { z } from "zod";
import type { AccountEventRecord } from "./event-message";

const text = z.string();
const id = text.min(1);
const member = z.object({
  type: z.enum(["user", "agent"]),
  id,
  name: text.optional(),
});
const assigned = {
  from: member.nullable(),
  to: member.nullable(),
  taken: z.boolean(),
};
const chat = {
  chatId: id,
  channel: z.enum(DEVICE_TYPES),
  deviceId: id.optional(),
  isGroup: z.boolean().optional(),
};
const message = {
  ...chat,
  deviceId: id,
  messageId: id,
  messageType: z.enum(STORED_MESSAGE_TYPES),
  by: z.enum(["contact", "user", "agent", "api", "device"]),
  isGroup: z.boolean(),
};
const scheduled = {
  ...chat,
  deviceId: id,
  isGroup: z.boolean(),
  scheduledMessageId: id,
  scheduledAt: id,
  author: member,
};
const email = { campaignName: text, recipientId: id };
const stage = { stageId: id, stageName: text };
const label = z.object({ id, label: text });
const custom = {
  customFields: z.array(label).optional(),
  template: z
    .object({
      id,
      name: text,
      change: z.enum(["linked", "unlinked", "upgraded", "field_removed"]),
    })
    .optional(),
};
const tagged = z.object({ tags: z.array(label) });
const empty = z.object({});
const money = z.number().nullable();

// Runtime boundary for mixed SQL, Go and Typescript producers. New types must
// have a shape here before they can be published. Project only declared fields.
const contracts = {
  "contact.created": z.object({ source: z.enum(CONTACT_SOURCES) }),
  "contact.updated": z.object({
    ...custom,
    fields: z.array(z.enum(["name", "email", "phone", "avatar"])).optional(),
  }),
  "contact.tagged": tagged,
  "contact.untagged": tagged,
  "contact.merged": z.object({ fromContactId: id }),
  "contact.deleted": empty,
  "deal.created": z.object({ ...stage, pipelineId: id, pipelineName: text }),
  "deal.updated": z.object({
    ...custom,
    valueCents: z.object({ from: money, to: money }).optional(),
  }),
  "deal.tagged": tagged,
  "deal.untagged": tagged,
  "deal.stage_moved": z.object({
    fromStageId: id,
    fromStageName: text,
    toStageId: id,
    toStageName: text,
  }),
  "deal.won": empty,
  "deal.lost": z.object({ reason: text.nullable() }),
  "deal.reopened": z.object(stage),
  "deal.assigned": z.object(assigned),
  "deal.removed": z.object({ pipelineName: text, stageName: text }),
  "deal.stalled": z.object({
    ...stage,
    stageEnteredAt: id,
    stalledDays: z.number(),
  }),
  "deal.note_added": z.object({ noteId: id }),
  "lead.received": z.object({
    webhookId: id,
    webhookName: text,
    contact: z.enum(["created", "reused"]),
    deal: z.enum(["created", "reused"]).nullable(),
    assignment: z.enum(["assigned", "kept", "unavailable", "none"]),
  }),
  "chat.started": z.object({
    ...chat,
    by: z.enum(["contact", "user", "agent", "device"]),
  }),
  "chat.assigned": z.object({ ...chat, ...assigned }),
  "chat.updated": z.object({
    ...chat,
    fields: z.array(z.enum(["name", "avatar"])),
  }),
  "chat.deleted": z.object(chat),
  "chat.message_received": z.object(message),
  "chat.message_sent": z.object(message),
  "chat.message_delivered": z.object(message),
  "chat.message_read": z.object(message),
  "chat.message_failed": z.object({ ...message, reason: text.nullable() }),
  "chat.message_edited": z.object(message),
  "chat.message_deleted": z.object(message),
  "chat.message_reacted": z.object({
    ...message,
    messageId: id.nullable(),
    messageType: message.messageType.nullable(),
    removed: z.boolean(),
  }),
  "chats.waiting": z.object({
    channel: chat.channel,
    deviceId: id,
    deviceName: text,
    reason: z.enum(["chat_limit", "wait_time"]),
    chats: z.number().int().nonnegative(),
    waitingSince: id,
  }),
  "scheduled_message.sent": z.object({ ...scheduled, messageId: id }),
  "scheduled_message.failed": z.object({ ...scheduled, reason: text }),
  "scheduled_message.canceled": z.object({ ...scheduled, reason: id }),
  "email.delivered": z.object(email),
  "email.opened": z.object(email),
  "email.clicked": z.object({ ...email, link: text.nullable() }),
  "email.bounced": z.object({ ...email, reason: text.nullable() }),
  "email.complained": z.object(email),
  "email.unsubscribed": z.object(email),
  "email_campaign.started": z.object({
    campaignName: text,
    resumed: z.boolean(),
  }),
  "email_campaign.paused": z.object({ campaignName: text, reason: id }),
  "email_campaign.completed": z.object({ campaignName: text }),
  "action.requested": z.object({ kind: id, title: text.optional() }),
  "action.decided": z.object({
    kind: id,
    outcome: z.enum(["approved", "refused", "expired", "cancelled"]),
    via: z.enum(["dashboard", "whatsapp"]).nullable(),
    adjust: z.boolean().optional(),
  }),
  "action.failed": z.object({ kind: id, title: text.optional() }),
  "handoff.opened": empty,
  "handoff.assumed": z.object({ via: id }),
  "handoff.closed": empty,
} satisfies Record<AccountEventType, z.ZodTypeAny>;

export function eventPayload(type: AccountEventType, payload: unknown) {
  if (!ACCOUNT_EVENT_TYPES.includes(type)) return null;
  const checked = contracts[type].safeParse(payload);
  return checked.success
    ? (checked.data as AccountEventRecord["payload"])
    : null;
}
