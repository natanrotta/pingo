import { container } from "tsyringe";
import {
  SCHEDULED_MESSAGE_LIMITS,
  type ScheduledMessageDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  scheduledMessageNotFound,
  scheduledMessageTimeInvalid,
} from "@modules/conversations/application/service/scheduled-message-errors";
import {
  CreateScheduledMessageUseCase,
  UpdateScheduledMessageUseCase,
} from "@modules/conversations/application/use-case/scheduled-messages";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import type { IScheduledMessagesRepository } from "@modules/conversations/domain/repository/scheduled-messages-repository.interface";
import {
  ScheduleMessageArgsSchema,
  UpdateScheduledMessageArgsSchema,
} from "@modules/public-api/application/dto/mcp-tool.dto";
import { scheduledView } from "@modules/public-api/application/service/scheduled-messages-tools.service";
import { wholeUntrusted } from "@modules/public-api/application/service/tool-answer";
import { SENDS } from "@modules/public-api/application/service/tool-hints";
import {
  CHAT_JID,
  DEVICE_ID,
  pickDevice,
} from "@modules/public-api/application/service/whatsapp-tools.service";
import { ConflictError, ForbiddenError, NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { scheduleRefusal } from "@shared/util/schedule-window";
import {
  type ActionContext,
  type ActionPlan,
  type AgentAction,
  defineAction,
} from "./agent-action";
import { aboutChat, chatOf, clip, isGroup } from "./conversations.action";

const chatNotFound = (): NotFoundError =>
  new NotFoundError("Chat not found", undefined, ErrorCodes.CHAT_NOT_FOUND);

const answer = (saved: ScheduledMessageDTO) =>
  wholeUntrusted(scheduledView(saved));

/** What the approval shows: when, what happens if the person answers, and the
 *  text as it will go. */
const describe = (
  message: { text: string; scheduledAt: Date; cancelOnReply: boolean },
  { t }: ActionContext,
): Pick<ActionPlan, "summary" | "body"> => ({
  summary: clip(message.text),
  body: {
    version: 1,
    blocks: [
      {
        type: "fields",
        items: [
          {
            label: t("conversations.scheduled.when"),
            value: t("conversations.scheduled.at", {
              when: message.scheduledAt,
            }),
          },
          {
            label: t("conversations.scheduled.onReply"),
            value: t(
              message.cancelOnReply
                ? "conversations.scheduled.cancels"
                : "conversations.scheduled.keeps",
            ),
          },
        ],
      },
      { type: "message", text: message.text },
    ],
  },
});

/** A message to a group is that action of the policy, now or later; but an
 *  agent that may not schedule does not schedule there either. */
async function kindOf(
  { accountId, agentId }: ActionContext,
  toGroup: boolean,
): Promise<"send_group_message" | "schedule_message"> {
  if (!toGroup) return "schedule_message";
  const agent = await container
    .resolve<IAgentsRepository>(DI_TOKENS.AgentsRepository)
    .findById(accountId, agentId);
  if (!agent?.maySchedule(true)) {
    throw new ForbiddenError(
      "This agent may not schedule messages",
      undefined,
      ErrorCodes.AGENT_ACTION_BLOCKED,
    );
  }
  return "send_group_message";
}

/** The person wrote while the approval waited: what the user said yes to was
 *  meant for somebody who had not answered. */
function requireNoReply(
  lastInboundAt: string | null,
  requestedAt: Date | undefined,
): void {
  if (!requestedAt || !lastInboundAt) return;
  if (new Date(lastInboundAt) <= requestedAt) return;
  throw new ConflictError(
    "The person answered while this waited for the approval",
    undefined,
    ErrorCodes.SCHEDULED_MESSAGE_REPLIED,
  );
}

const TEXT = {
  type: "string",
  maxLength: SCHEDULED_MESSAGE_LIMITS.body,
  description: "The message, as the person will read it.",
};
const SCHEDULED_AT = {
  type: "string",
  format: "date-time",
  description:
    "An ISO 8601 instant with its offset (2027-01-10T09:00:00-03:00), 5 minutes to 90 days ahead.",
};
const CANCEL_ON_REPLY = {
  type: "boolean",
  description:
    "true: the first message that arrives in the chat before the time calls it off, and you are told (scheduled_message.canceled). false: it goes anyway.",
};

/** One the agent scheduled, with its chat. */
async function ownWithChat(accountId: string, agentId: string, id: string) {
  const current = await container
    .resolve<IScheduledMessagesRepository>(
      DI_TOKENS.ScheduledMessagesRepository,
    )
    .findById(accountId, id);
  if (!current?.isOfAgent(agentId)) throw scheduledMessageNotFound();
  const [preview] = await container
    .resolve<IConversationsRepository>(DI_TOKENS.ConversationsRepository)
    .findChatPreviews(accountId, [current.chatId]);
  if (!preview) throw chatNotFound();
  return { current, chat: preview.toJSON() };
}

const messagesSchedule = defineAction({
  name: "messages_schedule",
  hints: SENDS,
  title: "Schedule a message",
  description: [
    "Schedules a text for a chat that already exists: it goes out by itself at its time, as yours, and a real person receives it. The chat becomes yours; one that is with the user or with another agent refuses you (AGENT_NOT_ASSIGNEE).",
    "By default it is called off when the person answers first (cancelOnReply).",
    "At its time it is checked again, and does not go when you are off, the chat is no longer yours, the action is blocked for you, the 24-hour window of an official number or of Instagram is closed, or a module is off. Then it is FAILED with the reason, you are told (scheduled_message.failed), and nothing sends it again by itself: decide again.",
    `A chat holds ${SCHEDULED_MESSAGE_LIMITS.maxPerChat} waiting messages. If it waits for an approval until less than 5 minutes before its time, it fails and has to be asked again; so it does when the person wrote while it waited and cancelOnReply is on (SCHEDULED_MESSAGE_REPLIED). Each call schedules one more: when you are not sure a call worked, look with scheduled_messages_list first.`,
  ].join(" "),
  properties: {
    deviceId: DEVICE_ID,
    chatJid: CHAT_JID,
    text: TEXT,
    scheduledAt: SCHEDULED_AT,
    cancelOnReply: {
      ...CANCEL_ON_REPLY,
      description: `${CANCEL_ON_REPLY.description} Default true.`,
    },
  },
  required: ["chatJid", "text", "scheduledAt"],
  args: ScheduleMessageArgsSchema,
  plan: async ({ deviceId, chatJid, ...message }, context) => {
    const device = await pickDevice(context, deviceId);
    const chat = await chatOf(context.accountId, device, chatJid);
    if (!chat) throw chatNotFound();
    const refusal = scheduleRefusal(message.scheduledAt, new Date());
    if (refusal) throw scheduledMessageTimeInvalid(refusal);
    return {
      kind: await kindOf(context, isGroup(chat, chatJid)),
      title: context.t("conversations.titles.schedule_message"),
      ...aboutChat(chat, chatJid),
      ...describe(message, context),
    };
  },
  execute: async (
    { deviceId, chatJid, text, ...rest },
    { accountId, agentId, origin, requestedAt },
  ) => {
    const device = await pickDevice({ accountId }, deviceId);
    const chat = await chatOf(accountId, device, chatJid);
    if (!chat) throw chatNotFound();
    if (rest.cancelOnReply) {
      requireNoReply(chat.toJSON().lastInboundAt, requestedAt);
    }
    return container.resolve(CreateScheduledMessageUseCase).execute(
      {
        accountId,
        author: { type: "agent", agentId },
        aiActionId: origin.aiActionId,
        chatId: chat.id,
        language: "en",
      },
      { body: text, ...rest },
    );
  },
  answer,
});

const scheduledMessagesUpdate = defineAction({
  name: "scheduled_messages_update",
  hints: { ...SENDS, idempotent: true },
  title: "Change a scheduled message",
  description:
    "Changes the text, the time or cancelOnReply of a message you scheduled, while it waits or after it failed: it waits again afterwards. Pass only what changes; one that failed needs a new time. Only your own: what the team scheduled is theirs (SCHEDULED_MESSAGE_NOT_FOUND). The chat must still be yours.",
  properties: {
    scheduledMessageId: {
      type: "string",
      description: "The id from messages_schedule or scheduled_messages_list.",
    },
    text: TEXT,
    scheduledAt: SCHEDULED_AT,
    cancelOnReply: CANCEL_ON_REPLY,
  },
  required: ["scheduledMessageId"],
  args: UpdateScheduledMessageArgsSchema,
  plan: async (
    { scheduledMessageId, text, scheduledAt, cancelOnReply },
    context,
  ) => {
    const { accountId, agentId, t } = context;
    const { current, chat } = await ownWithChat(
      accountId,
      agentId,
      scheduledMessageId,
    );
    if (scheduledAt && +scheduledAt !== +current.scheduledAt) {
      const refusal = scheduleRefusal(scheduledAt, new Date());
      if (refusal) throw scheduledMessageTimeInvalid(refusal);
    }
    return {
      kind: await kindOf(context, chat.isGroup),
      title: t("conversations.titles.reschedule"),
      chatId: chat.id,
      contactId: chat.contactId,
      target: {
        type: "chat",
        label: chat.name ?? chat.phone ?? chat.jid ?? chat.id,
      },
      ...describe(
        {
          text: text ?? current.body,
          scheduledAt: scheduledAt ?? current.scheduledAt,
          cancelOnReply: cancelOnReply ?? current.cancelOnReply,
        },
        context,
      ),
    };
  },
  execute: async (
    { scheduledMessageId, text, ...rest },
    { accountId, agentId, requestedAt },
  ) => {
    const { current, chat } = await ownWithChat(
      accountId,
      agentId,
      scheduledMessageId,
    );
    if (rest.cancelOnReply ?? current.cancelOnReply) {
      requireNoReply(chat.lastInboundAt, requestedAt);
    }
    return container
      .resolve(UpdateScheduledMessageUseCase)
      .execute(
        { accountId, id: scheduledMessageId, agentId, language: "en" },
        { body: text, ...rest },
      );
  },
  answer,
});

export const SCHEDULED_MESSAGES_ACTIONS: readonly AgentAction[] = [
  messagesSchedule,
  scheduledMessagesUpdate,
];
