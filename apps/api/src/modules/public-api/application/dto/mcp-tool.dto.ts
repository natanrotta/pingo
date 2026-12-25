import { z } from "zod";
import {
  AI_ACTION_STATUSES,
  INBOX_TABS,
  MAX_REPLY_BUTTONS,
  SCHEDULED_MESSAGE_LIMITS,
} from "@pingo/shared-types";
import {
  MAX_PAGE_SIZE,
  ListMessagesDTOSchema,
  SearchMessagesDTOSchema,
  chatRefField,
} from "@modules/conversations/application/dto/conversation.dto";
import { GetUpdatesQuerySchema } from "@modules/events/application/dto/device-updates.dto";
import {
  buttonsShapeOf,
  linkButtonShape,
  listShape,
  sharedContactsField,
  sharedLocationField,
} from "@modules/conversations/application/dto/channel-content.dto";
import { textField } from "@modules/messaging/application/dto/message.dto";
import { toDigits } from "@modules/messaging/domain/value-object/wa-jid";
import {
  DismissWaitingChatDTOSchema,
  ListWaitingChatsDTOSchema,
} from "@modules/replies/application/dto/waiting-chats.dto";

import {
  ListInstagramInteractionsDTOSchema,
  ReplyInstagramInteractionDTOSchema,
} from "@modules/instagram/application/dto/instagram.dto";

// Optional: a token that reaches a single device does not need to name it.
const deviceId = z.string().uuid().optional();

export const StatusArgsSchema = z.object({ deviceId }).strict();
const instant = z.string().datetime({ offset: true });
const scheduledInstant = instant.transform((value) => new Date(value));
const scheduledText = z
  .string()
  .trim()
  .min(1)
  .max(SCHEDULED_MESSAGE_LIMITS.body);

/** Who has a chat. `me` is the agent of the connection. */
export const assigneeField = z.union([
  z.enum(["me", "user", "none"]),
  z.object({ agentId: z.string().uuid() }).strict(),
]);
/** `chats_list`: the inbox of the account, as its tabs and filters read it. */
export const ListChatsArgsSchema = z
  .object({
    deviceId,
    filter: z.enum(INBOX_TABS).default("all"),
    search: z.string().trim().min(1).max(100).optional(),
    from: instant.optional(),
    to: instant.optional(),
    assignee: assigneeField.optional(),
    cursor: z.string().min(1).max(100).optional(),
    limit: z.number().int().min(1).max(MAX_PAGE_SIZE).default(50),
  })
  .strict();
export const GetChatArgsSchema = z
  .object({ deviceId, chatJid: chatRefField })
  .strict();

export const MAX_TRANSCRIPT_MESSAGES = 100;

export const TranscriptArgsSchema = z
  .object({
    deviceId,
    chatJid: chatRefField,
    limit: z.number().int().min(1).max(MAX_TRANSCRIPT_MESSAGES).default(30),
  })
  .strict();
export const GetMessagesArgsSchema = ListMessagesDTOSchema.extend({
  chatJid: chatRefField,
  deviceId,
}).strict();
export const SearchMessagesArgsSchema = SearchMessagesDTOSchema.extend({
  chatJid: chatRefField.optional(),
  deviceId,
}).strict();
export const GetUpdatesArgsSchema = GetUpdatesQuerySchema.extend({
  deviceId,
}).strict();
export const WaitingChatsArgsSchema = ListWaitingChatsDTOSchema.extend({
  deviceId,
}).strict();
export const NoReplyNeededArgsSchema = DismissWaitingChatDTOSchema.extend({
  deviceId,
}).strict();
export const DownloadMediaArgsSchema = z
  .object({ deviceId, messageId: z.string().uuid() })
  .strict();
export const MarkReadArgsSchema = z
  .object({ deviceId, chatJid: chatRefField })
  .strict();

/** What an agent schedules: called off when the person answers, unless it
 *  says otherwise. */
export const ScheduleMessageArgsSchema = z
  .object({
    deviceId,
    chatJid: chatRefField,
    text: scheduledText,
    scheduledAt: scheduledInstant,
    cancelOnReply: z.boolean().default(true),
  })
  .strict();
export const UpdateScheduledMessageArgsSchema = z
  .object({
    scheduledMessageId: z.string().uuid(),
    text: scheduledText.optional(),
    scheduledAt: scheduledInstant.optional(),
    cancelOnReply: z.boolean().optional(),
  })
  .strict()
  .refine(
    ({ text, scheduledAt, cancelOnReply }) =>
      text !== undefined ||
      scheduledAt !== undefined ||
      cancelOnReply !== undefined,
    { path: ["text"], message: "Pass what changes" },
  );
export const CancelScheduledMessageArgsSchema = z
  .object({ scheduledMessageId: z.string().uuid() })
  .strict();
export const ListScheduledMessagesArgsSchema = z
  .object({ deviceId, chatJid: chatRefField.optional() })
  .strict();

export const InstagramInteractionsArgsSchema =
  ListInstagramInteractionsDTOSchema.omit({ deviceId: true })
    .extend({ deviceId })
    .strict();
export const InstagramReplyArgsSchema = z
  .object({
    deviceId,
    interactionId: z.string().uuid(),
    kind: z.enum(["PUBLIC", "PRIVATE"]),
    text: z.string(),
    idempotencyKey: z.string().trim().min(8).max(200),
  })
  .strict()
  // The same limits as the REST API, which depend on the kind.
  .transform((args, ctx) => {
    const reply = ReplyInstagramInteractionDTOSchema.safeParse({
      kind: args.kind,
      text: args.text,
    });
    if (!reply.success) {
      for (const issue of reply.error.issues) ctx.addIssue(issue);
      return z.NEVER;
    }
    return { ...args, ...reply.data };
  });

/** What `messages_send` sends. A template is the only one of them an
 *  official number sends outside the 24-hour window. */
export const MCP_SEND_TYPES = [
  "text",
  "image",
  "audio",
  "video",
  "document",
  "sticker",
  "gif",
  "location",
  "contacts",
  "buttons",
  "list",
  "cta_url",
  "reaction",
  "heart",
  "template",
] as const;

/** What each interactive type is checked against, as the REST API does. Each
 *  channel then checks its own limits (`REPLY_BUTTONS_MAX`). */
const INTERACTIVE_SCHEMAS = {
  buttons: z.object(buttonsShapeOf(MAX_REPLY_BUTTONS)).strict(),
  list: z.object(listShape).strict(),
  cta_url: z.object(linkButtonShape).strict(),
};

/** The fields of an interactive send, by its type. */
const interactiveOf = (args: {
  type: keyof typeof INTERACTIVE_SCHEMAS;
  text?: string | undefined;
  header?: string | undefined;
  footer?: string | undefined;
  buttons?: unknown;
  buttonText?: string | undefined;
  sections?: unknown;
  url?: string | undefined;
}): Record<string, unknown> => {
  const { text, header, footer } = args;
  const frame = { text, header, footer };
  switch (args.type) {
    case "buttons":
      return { ...frame, buttons: args.buttons };
    case "list":
      return { ...frame, buttonText: args.buttonText, sections: args.sections };
    case "cta_url":
      return { ...frame, buttonText: args.buttonText, url: args.url };
  }
};

/** A phone in any mask, as its digits. */
const phoneField = z
  .string()
  // Never a chat's id, even a mistyped one: its digits would be somebody
  // else's number.
  .regex(/^[\d\s()+.-]+$/)
  .transform(toDigits)
  .pipe(z.string().min(8).max(15));

const sendShape = {
  deviceId,
  to: z.union([chatRefField, phoneField]),
  type: z.enum(MCP_SEND_TYPES).default("text"),
  text: textField.optional(),
  mediaId: z.string().uuid().optional(),
  mediaUrl: z
    .string()
    .url()
    .regex(/^https?:\/\//i)
    .optional(),
  fileName: z.string().trim().min(1).max(255).optional(),
  replyToMessageId: z.string().uuid().optional(),
  emoji: z.string().max(16).optional(),
  reactToMessageId: z.string().uuid().optional(),
  location: sharedLocationField.optional(),
  contacts: sharedContactsField.optional(),
  // Buttons, a list or a link button: `text` is the body. Each is checked
  // whole below, with the limits of its type.
  header: z.string().optional(),
  footer: z.string().optional(),
  buttons: z.array(z.unknown()).optional(),
  buttonText: z.string().optional(),
  sections: z.array(z.unknown()).optional(),
  url: z.string().optional(),
  // A template of the official number: `variables` by `TemplateVariable.key`.
  templateId: z.string().uuid().optional(),
  variables: z.record(z.string().max(100), z.string().max(1024)).optional(),
  lastMessageId: z.string().uuid().optional(),
  idempotencyKey: z.string().trim().min(8).max(200),
};

type SendFields = z.output<z.ZodObject<typeof sendShape>>;

/** What each type of message needs, whichever tool sends it. */
const checkMessage = (
  args: Partial<SendFields> & { type: SendFields["type"] },
  ctx: z.RefinementCtx,
): void => {
  const require = (field: keyof SendFields): void => {
    if (args[field] === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [field],
        message: `${field} is required when type is "${args.type}"`,
      });
    }
  };
  if (args.type === "text") {
    require("text");
  } else if (args.type === "heart") {
    // Nothing to carry.
  } else if (args.type === "template") {
    require("templateId");
    // The file of its header, when it has one: one of the two, or none.
    if (args.mediaId !== undefined && args.mediaUrl !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["mediaId"],
        message: "pass mediaId or mediaUrl for the template's header, not both",
      });
    }
  } else if (args.type === "reaction") {
    // An empty emoji removes the reaction, so it must be explicit.
    require("emoji");
    require("reactToMessageId");
  } else if (args.type === "location" || args.type === "contacts") {
    require(args.type);
  } else if (
    args.type === "buttons" ||
    args.type === "list" ||
    args.type === "cta_url"
  ) {
    const checked = INTERACTIVE_SCHEMAS[args.type].safeParse(
      interactiveOf({ ...args, type: args.type }),
    );
    for (const issue of checked.success ? [] : checked.error.issues) {
      ctx.addIssue(issue);
    }
  } else if ((args.mediaId === undefined) === (args.mediaUrl === undefined)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["mediaId"],
      message: `exactly one of mediaId and mediaUrl is required when type is "${args.type}"`,
    });
  }
};

export const SendArgsSchema = z
  .object(sendShape)
  .strict()
  .superRefine(checkMessage);

export type SendArgs = z.infer<typeof SendArgsSchema>;

type StartType = Exclude<
  (typeof MCP_SEND_TYPES)[number],
  "reaction" | "template"
>;

/** What `chats_start` sends: a first message is never a reaction, and a
 *  template is its own action, in `messages_send`. */
export const MCP_START_TYPES = MCP_SEND_TYPES.filter(
  (type): type is StartType => type !== "reaction" && type !== "template",
) as [StartType, ...StartType[]];

/** A first message: to a phone, with nothing of a chat that does not exist
 *  yet (no quote, no reaction, no last message read). */
export const StartChatArgsSchema = z
  .object(sendShape)
  .omit({
    emoji: true,
    reactToMessageId: true,
    replyToMessageId: true,
    lastMessageId: true,
    templateId: true,
    variables: true,
  })
  .extend({ to: phoneField, type: z.enum(MCP_START_TYPES).default("text") })
  .strict()
  .superRefine(checkMessage);

export type StartChatArgs = z.infer<typeof StartChatArgsSchema>;

/** The content of a send, whichever tool it came from. */
export type MessageArgs = Omit<
  StartChatArgs,
  "deviceId" | "to" | "idempotencyKey" | "type"
> &
  Pick<
    SendArgs,
    "type" | "emoji" | "reactToMessageId" | "templateId" | "variables"
  >;

/** `messages_delete`: one of ours, for everybody. */
export const DeleteMessageArgsSchema = z
  .object({
    deviceId,
    messageId: z.string().uuid(),
    idempotencyKey: z.string().trim().min(8).max(200),
  })
  .strict();

/** `chats_handoff`: who the chat goes to. */
const handoffShape = { deviceId, chatJid: chatRefField };

export const HandoffToAgentArgsSchema = z
  .object({
    ...handoffShape,
    to: z.object({ agentId: z.string().uuid() }).strict(),
  })
  .strict();

/** To the user there is no approval, so the reason is the whole request. */
export const HandoffToUserArgsSchema = z
  .object({
    ...handoffShape,
    to: z.literal("user"),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export const GetActionArgsSchema = z
  .object({ actionId: z.string().uuid() })
  .strict();

export const MAX_ACTIONS_PAGE = 50;
export const MAX_WORK_SUMMARY = 500;

export const ListActionsArgsSchema = z
  .object({
    /** What still waits for the user, instead of what is settled. */
    open: z.boolean().default(false),
    statuses: z
      .array(z.enum(AI_ACTION_STATUSES))
      .min(1)
      .max(AI_ACTION_STATUSES.length)
      .optional(),
    cursor: z.string().min(1).max(200).optional(),
    limit: z.number().int().min(1).max(MAX_ACTIONS_PAGE).default(20),
  })
  .strict();

export const MyWorkArgsSchema = z.object({}).strict();
export const NextWorkArgsSchema = z.object({}).strict();

export const DoneWorkArgsSchema = z
  .object({
    workId: z.string().uuid(),
    summary: z.string().trim().min(1).max(MAX_WORK_SUMMARY).optional(),
  })
  .strict();

export const ListWorksArgsSchema = z
  .object({
    /** What ended, instead of what waits or is with the agent. */
    finished: z.boolean().default(false),
    cursor: z.string().min(1).max(200).optional(),
    limit: z.number().int().min(1).max(MAX_ACTIONS_PAGE).default(20),
  })
  .strict();

/** The buttons, list or link button of `args`, as their schema reads them.
 *  Only for args that passed `SendArgsSchema` with this type. */
export const interactiveArgs = <Type extends keyof typeof INTERACTIVE_SCHEMAS>(
  type: Type,
  args: MessageArgs,
): z.output<(typeof INTERACTIVE_SCHEMAS)[Type]> =>
  INTERACTIVE_SCHEMAS[type].parse(interactiveOf({ ...args, type })) as z.output<
    (typeof INTERACTIVE_SCHEMAS)[Type]
  >;
