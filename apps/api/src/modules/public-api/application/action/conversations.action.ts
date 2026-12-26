import {
  REMOVES,
  SENDS,
  SETS,
} from "@modules/public-api/application/service/tool-hints";
import { container } from "tsyringe";
import {
  type AiActionBlock,
  type AiActionKind,
  type DeviceResponseDTO,
  INSTAGRAM_INTERACTIVE_LIMITS,
  INTERACTIVE_LIMITS as LIMITS,
  MAX_SHARED_CONTACTS,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { OpenHandoffUseCase } from "@modules/ai-actions/application/use-case/actions";
import type { IAgentsRepository } from "@modules/ai-actions/domain/repository/agents-repository.interface";
import type { ActionDescription } from "@modules/ai-actions/domain/value-object/action-description";
import { ChannelRegistry } from "@modules/conversations/application/service/channel-registry.service";
import { knownChatOf } from "@modules/conversations/application/service/known-recipient";
import {
  DeleteMessageUseCase,
  MarkChannelChatReadUseCase,
  SendChannelMessageUseCase,
  type SendRequestMessage,
} from "@modules/conversations/application/use-case/channel-messages";
import {
  AssignChatUseCase,
  ClaimChatForAgentUseCase,
} from "@modules/conversations/application/use-case/conversations";
import type { Chat } from "@modules/conversations/domain/entity/chat.entity";
import type { ChannelSendResult } from "@modules/conversations/domain/provider/channel.interface";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import { GetInstagramInteractionUseCase } from "@modules/instagram/application/use-case/interactions";
import { ReplyInstagramInteractionUseCase } from "@modules/instagram/application/use-case/interactions";
import { MAX_TEXT_LENGTH } from "@modules/messaging/application/dto/message.dto";
import {
  DeleteMessageArgsSchema,
  HandoffToAgentArgsSchema,
  HandoffToUserArgsSchema,
  InstagramReplyArgsSchema,
  interactiveArgs,
  MarkReadArgsSchema,
  MCP_SEND_TYPES,
  MCP_START_TYPES,
  type MessageArgs,
  NoReplyNeededArgsSchema,
  SendArgsSchema,
  StartChatArgsSchema,
} from "@modules/public-api/application/dto/mcp-tool.dto";
import {
  CHAT_JID,
  DEVICE_ID,
  pickDevice,
} from "@modules/public-api/application/service/whatsapp-tools.service";
import { DismissWaitingChatUseCase } from "@modules/replies/application/use-case/replies";
import { ListAccountTemplatesUseCase } from "@modules/whatsapp-official/application/use-case/templates";
import { BadRequestError, NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import type { ILoggerProvider } from "@shared/provider/logger-provider.interface";
import {
  type ActionContext,
  type AgentAction,
  defineAction,
} from "./agent-action";

/** A line of the history shows this much of a message. */
const SUMMARY_LENGTH = 140;

// By code point: cutting an emoji in half would produce invalid text.
export const clip = (text: string): string =>
  [...text].slice(0, SUMMARY_LENGTH).join("");

const body = (...blocks: (AiActionBlock | null)[]) => ({
  version: 1 as const,
  blocks: blocks.filter((block): block is AiActionBlock => block !== null),
});

const chatNotFound = (): NotFoundError =>
  new NotFoundError("Chat not found", undefined, ErrorCodes.CHAT_NOT_FOUND);

/** The chat a key names in a device (a jid, an id, or a phone's digits), as
 *  the send finds it; null when the device has none yet. */
export const chatOf = (
  accountId: string,
  device: DeviceResponseDTO,
  key: string,
): Promise<Chat | null> =>
  knownChatOf(
    container.resolve<IConversationsRepository>(
      DI_TOKENS.ConversationsRepository,
    ),
    container.resolve(ChannelRegistry),
    { accountId, device: { id: device.id, type: device.type }, key },
  );

/** What a history line and an approval say about a chat. Its name was
 *  written by somebody else: it is shown, never obeyed. */
export const aboutChat = (
  chat: Chat | null,
  fallback: string,
): Pick<ActionDescription, "chatId" | "contactId" | "target"> => ({
  chatId: chat?.id ?? null,
  contactId: chat?.contactId ?? null,
  target: {
    type: "chat",
    label: chat?.name ?? chat?.phone ?? chat?.jid ?? fallback,
  },
});

export const isGroup = (chat: Chat | null, key: string): boolean =>
  chat ? chat.toJSON().isGroup : key.endsWith("@g.us");

const toMessage = (args: MessageArgs): SendRequestMessage => {
  // The schema has already checked what each type requires.
  switch (args.type) {
    case "text":
      return { type: "text", text: args.text ?? "" };
    case "heart":
      return { type: "heart" };
    case "reaction":
      return {
        type: "reaction",
        emoji: args.emoji ?? "",
        targetMessageId: args.reactToMessageId ?? "",
      };
    case "location":
      return { type: "location", location: args.location! };
    case "contacts":
      return { type: "contacts", contacts: args.contacts! };
    case "buttons":
      return { type: "buttons", ...interactiveArgs("buttons", args) };
    case "list":
      return { type: "list", ...interactiveArgs("list", args) };
    case "cta_url":
      return { type: "cta_url", ...interactiveArgs("cta_url", args) };
    case "template":
      return {
        type: "template",
        templateId: args.templateId ?? "",
        variables: args.variables ?? {},
        ...(args.mediaId
          ? { headerMedia: { id: args.mediaId } }
          : args.mediaUrl
            ? { headerMedia: { url: args.mediaUrl } }
            : {}),
      };
    default:
      return {
        type: args.type,
        // The schema lets exactly one of them through.
        media: args.mediaId
          ? { id: args.mediaId }
          : { url: args.mediaUrl ?? "" },
        caption: args.text,
        fileName: args.fileName,
      };
  }
};

/** `{{1}}` or `{{first_name}}`, as a template's texts name a variable. */
const PLACEHOLDER = /\{\{\s*([^{}\s]+)\s*\}\}/g;

/**
 * A template as the person will read it: its name and its body with the
 * variables filled in. One that the device does not have is named by its id:
 * the send is what refuses it.
 */
const describeTemplate = async (
  args: MessageArgs,
  device: DeviceResponseDTO,
  { accountId, t }: ActionContext,
): Promise<Pick<ActionDescription, "summary" | "body">> => {
  const { templates } = await container
    .resolve(ListAccountTemplatesUseCase)
    .execute(accountId, device.id);
  const template = templates.find(({ id }) => id === args.templateId);
  const values = args.variables ?? {};
  const name = template
    ? `${template.name} (${template.language})`
    : (args.templateId ?? "");
  const filled = (text: string, component: string): string =>
    text.replace(
      PLACEHOLDER,
      (whole, label: string) => values[`${component}.${label}`] ?? whole,
    );
  const variables = (template?.variables ?? [])
    .filter(({ key }) => values[key] !== undefined)
    .map(({ key, label }) => ({ label: `{{${label}}}`, value: values[key]! }));
  return {
    summary: name,
    body: body(
      {
        type: "fields",
        items: [
          { label: t("conversations.fields.template"), value: name },
          ...variables,
        ],
      },
      template
        ? { type: "message", text: filled(template.body, "body") }
        : null,
    ),
  };
};

/** What the user reads of a message before it goes: its text as a message,
 *  and what else it carries by name. */
const describeMessage = (
  args: MessageArgs,
  { t }: ActionContext,
): Pick<ActionDescription, "summary" | "body"> => {
  if (args.type === "reaction") {
    const reaction = args.emoji || t("conversations.reactionRemoved");
    return {
      summary: reaction,
      body: body({
        type: "fields",
        items: [{ label: t("conversations.fields.reaction"), value: reaction }],
      }),
    };
  }
  const type = t(`conversations.types.${args.type}`);
  return {
    summary: args.text ? clip(args.text) : type,
    body: body(
      args.type === "text"
        ? null
        : {
            type: "fields",
            items: [
              { label: t("conversations.fields.type"), value: type },
              ...(args.fileName
                ? [
                    {
                      label: t("conversations.fields.file"),
                      value: args.fileName,
                    },
                  ]
                : []),
            ],
          },
      args.text ? { type: "message", text: args.text } : null,
    ),
  };
};

interface SendCall extends MessageArgs {
  deviceId?: string | undefined;
  to: string;
  idempotencyKey: string;
  replyToMessageId?: string | undefined;
  lastMessageId?: string | undefined;
}

/**
 * The one send of an agent. A chat that did not exist before it becomes the
 * agent's afterwards: the runner could not give it one that was not there.
 */
const send = async (
  args: SendCall,
  { accountId, agentId }: ActionContext,
): Promise<ChannelSendResult> => {
  const device = await pickDevice({ accountId }, args.deviceId);
  const existed = (await chatOf(accountId, device, args.to)) !== null;
  const sent = await container.resolve(SendChannelMessageUseCase).execute({
    accountId,
    deviceId: device.id,
    // As the tools name chats: a jid, an id, or a phone's digits.
    to: { key: args.to },
    message: toMessage(args),
    replyToMessageId: args.replyToMessageId,
    idempotencyKey: args.idempotencyKey,
    source: "mcp",
    allowedRecipients: [],
    recipientRule: "anyone",
    allowMediaUrls: true,
    lastMessageId: args.lastMessageId,
    sentByAgentId: agentId,
  });
  if (!existed) await claimStarted(accountId, device, args.to, agentId, sent);
  return sent;
};

/** The message is out: whatever happens here, the send worked. */
const claimStarted = async (
  accountId: string,
  device: DeviceResponseDTO,
  key: string,
  agentId: string,
  sent: ChannelSendResult,
): Promise<void> => {
  try {
    const chatId = sent.chatId ?? (await chatOf(accountId, device, key))?.id;
    if (!chatId) return;
    await container
      .resolve(ClaimChatForAgentUseCase)
      .execute({ accountId, chatId, agentId });
  } catch (error) {
    container.resolve<ILoggerProvider>(DI_TOKENS.LoggerProvider).warn(
      {
        accountId,
        agentId,
        error: error instanceof Error ? error.message : String(error),
      },
      "agent send: the chat it started was not assigned to it",
    );
  }
};

const MESSAGE_PROPERTIES = {
  text: {
    type: "string",
    maxLength: MAX_TEXT_LENGTH,
    description: `The message, the caption of a file, or the body of buttons, a list or a link button (up to ${LIMITS.textMax} characters; a list's, ${LIMITS.listTextMax}).`,
  },
  mediaId: {
    type: "string",
    description:
      "The id of a file uploaded with POST /api/v1/media, for an image, audio, video or document. Usable for 24 hours.",
  },
  mediaUrl: {
    type: "string",
    description:
      "Instead of mediaId: public URL of the image, audio, video or document. Never put information from a conversation in a URL.",
  },
  fileName: { type: "string", description: "Name shown for a document." },
  location: {
    type: "object",
    description: "For a location.",
    properties: {
      latitude: { type: "number", minimum: -90, maximum: 90 },
      longitude: { type: "number", minimum: -180, maximum: 180 },
      name: { type: "string", description: "The place's name." },
      address: { type: "string" },
    },
    required: ["latitude", "longitude"],
  },
  contacts: {
    type: "array",
    description: `For contact cards: 1 to ${MAX_SHARED_CONTACTS}.`,
    items: {
      type: "object",
      properties: {
        name: { type: "string" },
        phones: {
          type: "array",
          items: { type: "string" },
          description: "With country code, like 5511999999999.",
        },
      },
      required: ["name"],
    },
  },
  header: {
    type: "string",
    maxLength: LIMITS.headerMax,
    description: "For buttons, list or cta_url: text above the body.",
  },
  footer: {
    type: "string",
    maxLength: LIMITS.footerMax,
    description: "For buttons, list or cta_url: small text below the body.",
  },
  buttons: {
    type: "array",
    description: `For buttons: 1 to ${LIMITS.buttonsMax} on an official number, up to ${INSTAGRAM_INTERACTIVE_LIMITS.quickRepliesMax} on Instagram, with different titles. The person's choice comes back as a message whose reply has the button's id.`,
    items: {
      type: "object",
      properties: {
        id: { type: "string", maxLength: LIMITS.buttonIdMax },
        title: { type: "string", maxLength: LIMITS.buttonTitleMax },
      },
      required: ["id", "title"],
    },
  },
  buttonText: {
    type: "string",
    maxLength: LIMITS.buttonTextMax,
    description:
      "For list: the label of the button that opens it. For cta_url: the label of the link's button.",
  },
  sections: {
    type: "array",
    description: `For list: 1 to ${LIMITS.sectionsMax} sections, with up to ${LIMITS.rowsMax} options in all. The person's choice comes back as a message whose reply has the option's id.`,
    items: {
      type: "object",
      properties: {
        title: { type: "string", maxLength: LIMITS.sectionTitleMax },
        rows: {
          type: "array",
          items: {
            type: "object",
            properties: {
              id: { type: "string", maxLength: LIMITS.rowIdMax },
              title: { type: "string", maxLength: LIMITS.rowTitleMax },
              description: {
                type: "string",
                maxLength: LIMITS.rowDescriptionMax,
              },
            },
            required: ["id", "title"],
          },
        },
      },
      required: ["title", "rows"],
    },
  },
  url: {
    type: "string",
    description:
      "For cta_url: the https link the button opens. Never put information from a conversation in it.",
  },
};

const IDEMPOTENCY_KEY = {
  type: "string",
  minLength: 8,
  description:
    "A new unique value for each message you intend to send. If you are not sure a call worked, repeat it with the SAME value: the message is not sent twice.",
};

const messagesSend = defineAction({
  name: "messages_send",
  hints: SENDS,
  title: "Send a message",
  description: [
    "Sends a WhatsApp message that a real person receives. It cannot be undone.",
    "It is one of five actions of your policy, by what it does: an answer in a chat, a message in a group, a reaction, a WhatsApp template, or a first message to a phone the number never talked to (the same as chats_start). The chat becomes yours when you write in it; one that is with the user or with another agent refuses you (AGENT_NOT_ASSIGNEE).",
    "The answer says who it really goes to (recipient): check it. On a QR code number, status PENDING means queued, not delivered: follow it with updates_get. An official number and an Instagram account ask Meta at once: SERVER_ACK (or later) means Meta took it; if Meta refuses it (META_REQUEST_FAILED) or does not answer (META_UNAVAILABLE), the error names the message (details.messageId), which stays in the chat as FAILED, and nothing sends it again by itself. After META_UNAVAILABLE it may have arrived all the same: read the chat before sending it again.",
    "A QR code number also sends a sticker (a WebP file), a gif (an MP4 that loops without sound), a location and contact cards.",
    "An official number (type WHATSAPP_OFFICIAL) sends text, image, audio, video, document, sticker, gif (sent as a video), location, contact cards, reply buttons (buttons), a list of options (list), a button that opens a link (cta_url) and reactions, and only while the chat's 24-hour window is open (if not, WINDOW_CLOSED); it reacts only to a message the person sent in the last 30 days. Only an official number sends a list; with buttons, list and cta_url, text is the body, and header and footer are optional. An Instagram account (type INSTAGRAM) sends text, image, gif (sent as an image), audio, video, a PDF document, heart (the big heart, no other field), buttons (as quick replies: up to 13, no header or footer), cta_url (a button that opens a link, text up to 640 characters, no header or footer) and reactions, but only with emoji ❤ (an empty emoji removes it; any other is refused with CHANNEL_NOT_SUPPORTED), and only while the chat's 24-hour window is open; a comment is answered with instagram_reply instead. Its answer has the chatId, and not the recipient. A kind of message the device cannot send is refused (CHANNEL_NOT_SUPPORTED): see devices_capabilities.",
    "A file is mediaId (a file uploaded with POST /api/v1/media, for 24 hours) or mediaUrl.",
    "A template (type template, only an official number) is the one message that goes outside the 24-hour window, and to a phone that never wrote: pass templateId and variables, from templates_list; when its header is an image or a document, the file is mediaId or mediaUrl. An account usually asks its user to approve it first.",
    "Prefer answering people who already wrote. Writing first to someone is limited per day, because it can get the number banned.",
  ].join(" "),
  properties: {
    deviceId: DEVICE_ID,
    to: {
      type: "string",
      description:
        "A chat's jid (best; in an official number, the chat's id) or a phone with country code, like 5511999999999.",
    },
    type: {
      type: "string",
      enum: [...MCP_SEND_TYPES],
      description: "Default text.",
    },
    ...MESSAGE_PROPERTIES,
    replyToMessageId: {
      type: "string",
      description: "Quotes this message, which must be in the same chat.",
    },
    emoji: {
      type: "string",
      description: 'For a reaction. "" removes it. Instagram only takes "❤".',
    },
    templateId: {
      type: "string",
      description:
        "For a template: its id, from templates_list. Only one with canSend true, and only an official number.",
    },
    variables: {
      type: "object",
      additionalProperties: { type: "string" },
      description:
        'For a template: the value of each of its variables, by the key templates_list gives (like "body.1" or "header.1").',
    },
    reactToMessageId: {
      type: "string",
      description: "The message to react to, in the same chat.",
    },
    lastMessageId: {
      type: "string",
      description:
        "When you answer: the id of the last message you read in this chat, yours or theirs. If the chat has a newer one, nothing is sent (CHAT_CHANGED): read it with messages_list and decide again. If your answer has several messages, pass it only in the first one.",
    },
    idempotencyKey: IDEMPOTENCY_KEY,
  },
  required: ["to", "idempotencyKey"],
  args: SendArgsSchema,
  plan: async (args, context) => {
    const device = await pickDevice(context, args.deviceId);
    const chat = await chatOf(context.accountId, device, args.to);
    const kind: AiActionKind =
      args.type === "reaction"
        ? "react"
        : args.type === "template"
          ? "send_wa_template"
          : isGroup(chat, args.to)
            ? "send_group_message"
            : chat
              ? "send_message"
              : "start_chat";
    return {
      kind,
      title: context.t(`conversations.titles.${kind}`),
      ...aboutChat(chat, args.to),
      ...(args.type === "template"
        ? await describeTemplate(args, device, context)
        : describeMessage(args, context)),
    };
  },
  execute: send,
});

const chatsStart = defineAction({
  name: "chats_start",
  hints: SENDS,
  title: "Start a conversation",
  description: [
    "Writes first to a phone the number never talked to. A real person receives it, and it cannot be undone.",
    "It is limited per day, because it can get the number banned, and an account usually asks its user to approve it first. An official number only starts with a template: there, use messages_send with type template (this is refused with WINDOW_CLOSED).",
    "When the number already has a chat with that phone, it is refused: answer it with messages_send. The new chat becomes yours.",
  ].join(" "),
  properties: {
    deviceId: DEVICE_ID,
    to: {
      type: "string",
      description: "A phone with country code, like 5511999999999.",
    },
    type: {
      type: "string",
      enum: [...MCP_START_TYPES],
      description: "Default text.",
    },
    ...MESSAGE_PROPERTIES,
    idempotencyKey: IDEMPOTENCY_KEY,
  },
  required: ["to", "idempotencyKey"],
  args: StartChatArgsSchema,
  plan: async (args, context) => {
    const device = await pickDevice(context, args.deviceId);
    if (await chatOf(context.accountId, device, args.to)) {
      throw new BadRequestError(
        "This number already has a chat with that phone: answer it with messages_send",
        undefined,
        ErrorCodes.BAD_REQUEST,
      );
    }
    return {
      kind: "start_chat",
      title: context.t("conversations.titles.start_chat"),
      ...aboutChat(null, args.to),
      ...describeMessage(args, context),
    };
  },
  execute: send,
});

const chatsMarkRead = defineAction({
  name: "chats_mark_read",
  hints: { ...SETS, openWorld: true },
  title: "Mark a chat as read",
  description:
    "Marks the messages of a chat as read. The other person sees the blue ticks. With type WHATSAPP, the number must be connected.",
  properties: { deviceId: DEVICE_ID, chatJid: CHAT_JID },
  required: ["chatJid"],
  args: MarkReadArgsSchema,
  plan: async ({ deviceId, chatJid }, context) => {
    const device = await pickDevice(context, deviceId);
    return {
      kind: "mark_read",
      title: context.t("conversations.titles.mark_read"),
      ...aboutChat(await chatOf(context.accountId, device, chatJid), chatJid),
    };
  },
  execute: async ({ deviceId, chatJid }, { accountId }) =>
    container
      .resolve(MarkChannelChatReadUseCase)
      .execute(
        accountId,
        (await pickDevice({ accountId }, deviceId)).id,
        { key: chatJid },
        { allowedRecipients: [], recipientRule: "anyone" },
      ),
});

const chatsDismiss = defineAction({
  name: "chats_dismiss",
  hints: SETS,
  title: "No answer needed",
  description:
    'Takes a chat off chats_waiting without answering, for example after an "ok, thanks". Nobody on WhatsApp sees it. A newer message brings the chat back.',
  properties: {
    deviceId: DEVICE_ID,
    chatJid: CHAT_JID,
    lastMessageId: {
      type: "string",
      description: "The id of the last message you read in this chat.",
    },
  },
  required: ["chatJid", "lastMessageId"],
  args: NoReplyNeededArgsSchema,
  plan: async ({ deviceId, chatJid }, context) => {
    const device = await pickDevice(context, deviceId);
    return {
      kind: "dismiss_waiting",
      title: context.t("conversations.titles.dismiss_waiting"),
      ...aboutChat(await chatOf(context.accountId, device, chatJid), chatJid),
    };
  },
  execute: async ({ deviceId, chatJid, lastMessageId }, { accountId }) =>
    container
      .resolve(DismissWaitingChatUseCase)
      .execute(
        accountId,
        (await pickDevice({ accountId }, deviceId)).id,
        { chatJid, lastMessageId },
        [],
      ),
});

const instagramReply = defineAction({
  name: "instagram_reply",
  hints: SENDS,
  title: "Answer a comment or a mention",
  description: [
    "Answers a comment or a mention of instagram_interactions. It cannot be undone.",
    "PUBLIC posts an answer under the comment, which everybody sees; for a mention, in the post where the account was mentioned.",
    "PRIVATE sends one message to who commented, only once and within 7 days; it lands in their chat, which can then take direct messages.",
    "If you are not sure a call worked, repeat it with the SAME idempotencyKey.",
  ].join(" "),
  properties: {
    deviceId: DEVICE_ID,
    interactionId: {
      type: "string",
      description: "The id from instagram_interactions.",
    },
    kind: { type: "string", enum: ["PUBLIC", "PRIVATE"] },
    text: { type: "string", description: "The answer." },
    idempotencyKey: {
      type: "string",
      minLength: 8,
      description: "A new unique value for each answer you intend to send.",
    },
  },
  required: ["interactionId", "kind", "text", "idempotencyKey"],
  args: InstagramReplyArgsSchema,
  plan: async ({ deviceId, interactionId, kind, text }, context) => {
    const { accountId, t } = context;
    const device = await pickDevice(context, deviceId);
    const interaction = await container
      .resolve(GetInstagramInteractionUseCase)
      .execute(accountId, device.id, interactionId);
    return {
      kind: "instagram_reply",
      title: t("conversations.titles.instagram_reply"),
      summary: clip(text),
      chatId: interaction.chatId ?? null,
      target: {
        type: "chat",
        label: interaction.username
          ? `@${interaction.username}`
          : t("conversations.instagram.someone"),
      },
      body: body(
        {
          type: "fields",
          items: [
            {
              label: t("conversations.fields.type"),
              value: t(`conversations.instagram.${kind}`),
            },
          ],
        },
        { type: "message", text },
      ),
    };
  },
  execute: async (
    { deviceId, interactionId, kind, text, idempotencyKey },
    { accountId, agentId },
  ) =>
    container.resolve(ReplyInstagramInteractionUseCase).execute({
      accountId,
      deviceId: (await pickDevice({ accountId }, deviceId)).id,
      interactionId,
      reply: { kind, text },
      idempotencyKey,
      source: "mcp",
      sentByAgentId: agentId,
      allowedRecipients: [],
    }),
});

const messagesDelete = defineAction({
  name: "messages_delete",
  hints: { ...REMOVES, openWorld: true },
  title: "Delete a sent message",
  description:
    "Deletes for everybody a message this number sent: the person no longer sees it. It cannot be undone. Only where the device can (deleteForEveryone in devices_capabilities) and while WhatsApp still lets it (if not, MESSAGE_NOT_DELETABLE). It is queued like a send: follow it with updates_get. If you are not sure a call worked, repeat it with the SAME idempotencyKey.",
  properties: {
    deviceId: DEVICE_ID,
    messageId: {
      type: "string",
      description: "The id of a message of ours, from messages_list.",
    },
    idempotencyKey: {
      type: "string",
      minLength: 8,
      description: "A new unique value for each delete you intend to ask for.",
    },
  },
  required: ["messageId", "idempotencyKey"],
  args: DeleteMessageArgsSchema,
  plan: async ({ deviceId, messageId }, context) => {
    const { accountId, t } = context;
    const device = await pickDevice(context, deviceId);
    const conversations = container.resolve<IConversationsRepository>(
      DI_TOKENS.ConversationsRepository,
    );
    const message = await conversations.findMessage(
      accountId,
      device.id,
      messageId,
    );
    if (!message) {
      throw new NotFoundError(
        "Message not found",
        undefined,
        ErrorCodes.MESSAGE_NOT_FOUND,
      );
    }
    const chat = await conversations.findChatById(
      accountId,
      device.id,
      message.chatId,
    );
    const text = message.toJSON().content?.text;
    return {
      kind: "delete_message",
      title: t("conversations.titles.delete_message"),
      summary: text ? clip(text) : null,
      ...aboutChat(chat, message.chatJid ?? message.chatId),
      body: text ? body({ type: "message", text }) : null,
    };
  },
  execute: async ({ deviceId, messageId, idempotencyKey }, { accountId }) =>
    container.resolve(DeleteMessageUseCase).execute({
      accountId,
      deviceId: (await pickDevice({ accountId }, deviceId)).id,
      messageId,
      scope: "everyone",
      recipientRule: "anyone",
      source: "mcp",
      idempotencyKey,
    }),
});

/** A chat that is passed on exists: there is nothing to hand over otherwise. */
const chatToPass = async (
  accountId: string,
  deviceId: string | undefined,
  key: string,
): Promise<Chat> => {
  const device = await pickDevice({ accountId }, deviceId);
  const chat = await chatOf(accountId, device, key);
  if (!chat) throw chatNotFound();
  return chat;
};

/**
 * To another agent: an action of the policy ("Passar o chat"). To the user it
 * is a handoff, which no policy stops (`unruled`): it waits for "Assumir".
 */
const chatsHandoff = defineAction({
  name: "chats_handoff",
  hints: SETS,
  title: "Pass a chat on",
  description: [
    "Passes a chat of yours on, when you should not go on with it: somebody asks for a person, you cannot solve it, or it is another agent's subject.",
    "to: \"user\" hands it to the account's user, with reason (required: it is what the user reads). It is always allowed and waits in the user's pending list; the chat stays yours until the user takes it, and then you can no longer write in it.",
    "to: { agentId } gives it to another agent of the account (see agents_list) at once, or after an approval, as your policy says.",
  ].join(" "),
  properties: {
    deviceId: DEVICE_ID,
    chatJid: CHAT_JID,
    to: {
      description:
        'Who gets the chat: "user", or { "agentId": "<the other agent\'s id>" }.',
      oneOf: [
        { type: "string", enum: ["user"] },
        {
          type: "object",
          properties: { agentId: { type: "string" } },
          required: ["agentId"],
          additionalProperties: false,
        },
      ],
    },
  },
  required: ["chatJid", "to"],
  args: HandoffToAgentArgsSchema,
  plan: async ({ deviceId, chatJid, to }, { accountId, agentId, t }) => {
    if (to.agentId === agentId) {
      throw new BadRequestError(
        "The chat is already yours",
        undefined,
        ErrorCodes.BAD_REQUEST,
      );
    }
    const chat = await chatToPass(accountId, deviceId, chatJid);
    const agent = await container
      .resolve<IAgentsRepository>(DI_TOKENS.AgentsRepository)
      .findById(accountId, to.agentId);
    if (!agent || agent.isDeleted) {
      throw new NotFoundError(
        "Agent not found",
        undefined,
        ErrorCodes.AGENT_NOT_FOUND,
      );
    }
    return {
      kind: "chat_owner",
      title: t("conversations.titles.chat_owner", { agent: agent.name }),
      ...aboutChat(chat, chatJid),
    };
  },
  execute: async ({ deviceId, chatJid, to }, { accountId, origin }) => {
    const chat = await chatToPass(accountId, deviceId, chatJid);
    const assignee = await container.resolve(AssignChatUseCase).execute({
      accountId,
      chatId: chat.id,
      assignee: { type: "agent", agentId: to.agentId },
      origin,
    });
    return { chatId: chat.id, assignee };
  },
  unruled: async (raw, { accountId, agent, tokenId, reason, work, t }) => {
    if ((raw as { to?: unknown } | null)?.to !== "user") return null;
    const { reason: why, ...args } = HandoffToUserArgsSchema.parse({
      ...(raw as object),
      ...(reason !== null && { reason }),
    });
    const chat = await chatToPass(accountId, args.deviceId, args.chatJid);
    const opened = await container.resolve(OpenHandoffUseCase).execute({
      accountId,
      agent,
      tokenId,
      description: {
        title: t("conversations.titles.handoff"),
        ...aboutChat(chat, args.chatJid),
      },
      reason: why,
      args: { tool: "chats_handoff", args },
      work,
    });
    return [
      {
        type: "text",
        text: JSON.stringify({
          status: "handoff_open",
          actionId: opened.actionId,
          message: t("conversations.handoffAnswer"),
        }),
      },
    ];
  },
});

/** Messages, chats and what the agent hands over. */
export const CONVERSATIONS_ACTIONS: readonly AgentAction[] = [
  messagesSend,
  messagesDelete,
  chatsStart,
  chatsMarkRead,
  chatsDismiss,
  instagramReply,
  chatsHandoff,
];
