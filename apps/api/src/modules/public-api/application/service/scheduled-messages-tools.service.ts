import { container } from "tsyringe";
import {
  SCHEDULED_MESSAGE_LIMITS,
  type ScheduledMessageDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { agentOrigin } from "@modules/activity/domain/value-object/actor";
import type { Agent } from "@modules/ai-actions/domain/entity/agent.entity";
import { ChannelRegistry } from "@modules/conversations/application/service/channel-registry.service";
import { knownChatOf } from "@modules/conversations/application/service/known-recipient";
import { failureTextIn } from "@modules/conversations/application/service/scheduled-message-errors";
import { CancelScheduledMessageUseCase } from "@modules/conversations/application/use-case/scheduled-messages";
import type { ScheduledMessage } from "@modules/conversations/domain/entity/scheduled-message.entity";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import type { IScheduledMessagesRepository } from "@modules/conversations/domain/repository/scheduled-messages-repository.interface";
import {
  CancelScheduledMessageArgsSchema,
  ListScheduledMessagesArgsSchema,
} from "@modules/public-api/application/dto/mcp-tool.dto";
import { ForbiddenError, NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { scheduledMessagesOutput } from "./channel-outputs";
import { readTool } from "./read-tool.builder";
import { plain, wholeUntrusted } from "./tool-answer";
import { READS, REMOVES } from "./tool-hints";
import { CHAT_JID, DEVICE_ID, pickDevice } from "./whatsapp-tools.service";
import type { WhatsAppTool } from "./whatsapp-tools.service";

/** How many of an agent's come at once, the next to go first. */
const PAGE = 50;

const repository = () =>
  container.resolve<IScheduledMessagesRepository>(
    DI_TOKENS.ScheduledMessagesRepository,
  );

/** A scheduled message as a tool gives it. */
export const scheduledView = ({
  id,
  chatId,
  deviceId,
  body,
  author,
  scheduledAt,
  cancelOnReply,
  status,
  error,
  createdAt,
}: ScheduledMessageDTO) => ({
  id,
  chatId,
  deviceId,
  text: body,
  author: { type: author.type, id: author.id, name: author.name },
  scheduledAt,
  cancelOnReply,
  status,
  error,
  createdAt,
});

const viewOf = (message: ScheduledMessage) =>
  scheduledView(message.toJSON(failureTextIn("en")));

/** What waits in a chat, whoever scheduled it. */
export const waitingInChat = async (accountId: string, chatId: string) =>
  (await repository().listOpenByChat(accountId, chatId))
    .filter(({ status }) => status === "SCHEDULED")
    .map(viewOf);

/** What waits of an agent, in every chat. */
export const waitingOf = async (
  accountId: string,
  agentId: string,
  limit: number,
) => {
  const found = await repository().listWaitingByAgent(
    accountId,
    agentId,
    limit + 1,
  );
  return {
    items: found.slice(0, limit).map(viewOf),
    hasMore: found.length > limit,
  };
};

const requireAgent = (agent: Agent | null): Agent => {
  if (agent) return agent;
  throw new ForbiddenError(
    "Connect through the agent's URL",
    undefined,
    ErrorCodes.AGENT_REQUIRED,
  );
};

/** What an agent reads and gives up of the messages it scheduled. Scheduling
 *  and changing one are actions of its policy
 *  (`scheduled-messages.action.ts`). */
export const SCHEDULED_MESSAGES_TOOLS: WhatsAppTool[] = [
  readTool({
    name: "scheduled_messages_list",
    hints: READS,
    output: scheduledMessagesOutput,
    title: "Scheduled messages",
    description: `Without chatJid, the messages you scheduled that still wait for their time, in every chat, the next to go first (${PAGE} at most). With chatJid, every one of that chat (${SCHEDULED_MESSAGE_LIMITS.maxPerChat} can wait there), yours or of the team: the ones that wait (SCHEDULED) and the ones that did not go (FAILED, with error). Look here before you schedule again after a call you are not sure of.`,
    properties: { deviceId: DEVICE_ID, chatJid: CHAT_JID },
    args: ListScheduledMessagesArgsSchema,
    run: async ({ deviceId, chatJid }, { access, agent }) => {
      const { accountId } = access;
      if (!chatJid) {
        const { id } = requireAgent(agent);
        return wholeUntrusted(await waitingOf(accountId, id, PAGE));
      }
      const device = await pickDevice(access, deviceId);
      const chat = await knownChatOf(
        container.resolve<IConversationsRepository>(
          DI_TOKENS.ConversationsRepository,
        ),
        container.resolve(ChannelRegistry),
        {
          accountId,
          device: { id: device.id, type: device.type },
          key: chatJid,
        },
      );
      if (!chat) {
        throw new NotFoundError(
          "Chat not found",
          undefined,
          ErrorCodes.CHAT_NOT_FOUND,
        );
      }
      const open = await repository().listOpenByChat(accountId, chat.id);
      return wholeUntrusted({ items: open.map(viewOf), hasMore: false });
    },
  }),
  {
    name: "scheduled_messages_cancel",
    hints: REMOVES,
    title: "Cancel a scheduled message",
    description:
      "Calls off a message you scheduled: it is never sent, and cannot be brought back. One already sent, or being sent right now, cannot be canceled (SCHEDULED_MESSAGE_NOT_EDITABLE). Only your own: what the team scheduled is theirs.",
    readOnly: false,
    inputSchema: {
      type: "object",
      properties: {
        scheduledMessageId: {
          type: "string",
          description:
            "The id from messages_schedule or scheduled_messages_list.",
        },
      },
      required: ["scheduledMessageId"],
      additionalProperties: false,
    },
    run: async (raw, { access, agent }) => {
      const { id } = requireAgent(agent);
      const { scheduledMessageId } = CancelScheduledMessageArgsSchema.parse(
        raw ?? {},
      );
      await container
        .resolve(CancelScheduledMessageUseCase)
        .execute(access.accountId, scheduledMessageId, agentOrigin(id));
      return plain({ scheduledMessageId, status: "CANCELED" });
    },
  },
];
