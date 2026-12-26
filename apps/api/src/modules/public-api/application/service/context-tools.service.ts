import { container } from "tsyringe";
import {
  channelsFor,
  isFeatureActive,
  PLATFORM_FEATURES,
  readableEventTypes,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ApiAccess } from "@modules/account/domain/entity/api-token.entity";
import { ListAiActionsUseCase } from "@modules/ai-actions/application/use-case/actions";
import {
  GetContactHistoryUseCase,
  GetContactUseCase,
} from "@modules/contacts/application/use-case/contacts";
import {
  ListContactChatsUseCase,
  ListMessagesUseCase,
} from "@modules/conversations/application/use-case/conversations";
import type { ChatPreview } from "@modules/conversations/domain/entity/chat-preview.entity";
import type { IConversationsRepository } from "@modules/conversations/domain/repository/conversations-repository.interface";
import { ListContactEmailsUseCase } from "@modules/email-marketing/application/use-case/campaigns";
import type { RecordRef } from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import {
  GetDealUseCase,
  ListContactDealsUseCase,
  ListDealNotesUseCase,
} from "@modules/pipeline/application/use-case/deals";
import {
  type ContextGetArgs,
  ContextGetArgsSchema,
} from "@modules/public-api/application/dto/mcp-context-tool.dto";
import { READS } from "@modules/public-api/application/service/tool-hints";
import { NotFoundError } from "@shared/error";
import { ErrorCodes } from "@shared/error/error-codes";
import { contextGetOutput } from "./context-outputs";
import { customFieldsOf } from "./record-fields.service";
import { waitingInChat } from "./scheduled-messages-tools.service";
import { readTool } from "./read-tool.builder";
import { cutText, untrusted } from "./tool-answer";
import {
  transcriptLine,
  type ToolContext,
  type WhatsAppTool,
} from "./whatsapp-tools.service";

/** How much of each kind comes: a picture to act on, never a list to page.
 *  Each kind has its own tool for the rest. */
export const CONTEXT_LIMITS = {
  deals: 10,
  notes: 10,
  chats: 3,
  messages: 10,
  history: 15,
  fields: 30,
  requests: 10,
  emails: 5,
  /** Characters of one text, a message or a note. */
  text: 500,
} as const;

/** The open requests of an agent that are looked through. */
const OPEN_REQUESTS = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

/** One that was deleted meanwhile: the rest is still read. */
const orNull = <T>(reading: Promise<T>): Promise<T | null> =>
  reading.catch((error: unknown) => {
    if (error instanceof NotFoundError) return null;
    throw error;
  });

const conversations = () =>
  container.resolve<IConversationsRepository>(
    DI_TOKENS.ConversationsRepository,
  );

/** The fields that have an answer. */
async function answersOf(record: RecordRef) {
  return (await customFieldsOf(record))
    .filter(({ value }) => value !== null)
    .slice(0, CONTEXT_LIMITS.fields)
    .map(({ label, value }) => ({ label, value }));
}

/** Whose context it is. A deal and a contact that are not the account's are a
 *  404 here, before anything else is read; a group chat has no contact. */
async function contactOf(accountId: string, args: ContextGetArgs) {
  if (args.dealId) {
    const deal = await container
      .resolve(GetDealUseCase)
      .execute(accountId, args.dealId);
    return deal.contact.id;
  }
  if (args.contactId) return args.contactId;
  const [chat] = await conversations().findChatPreviews(accountId, [
    args.chatId as string,
  ]);
  if (!chat) {
    throw new NotFoundError(
      "Chat not found",
      undefined,
      ErrorCodes.CHAT_NOT_FOUND,
    );
  }
  return chat.toJSON().contactId;
}

/** The chat asked for first, then the ones with the newest message. */
async function chatsOf(
  { accountId, features }: ApiAccess,
  contactId: string | null,
  chatId: string | undefined,
) {
  const known = contactId
    ? await container
        .resolve(ListContactChatsUseCase)
        .execute({ accountId, contactId, limit: CONTEXT_LIMITS.chats })
    : [];
  const ids = [
    ...new Set([...(chatId ? [chatId] : []), ...known.map(({ id }) => id)]),
  ].slice(0, CONTEXT_LIMITS.chats);
  if (ids.length === 0) return [];
  const previews = await conversations().findChatPreviews(accountId, ids);
  const inOrder = ids.flatMap((id) =>
    previews.filter((preview) => preview.toJSON().id === id),
  );
  const seesScheduled =
    !features || isFeatureActive(features, "SCHEDULED_MESSAGES");
  const read = await Promise.all(
    inOrder.map((preview) =>
      orNull(chatWithMessages(accountId, preview, seesScheduled)),
    ),
  );
  return read.filter((chat) => chat !== null);
}

async function chatWithMessages(
  accountId: string,
  preview: ChatPreview,
  seesScheduled: boolean,
) {
  const chat = preview.toJSON();
  const [{ messages }, scheduled] = await Promise.all([
    container.resolve(ListMessagesUseCase).execute(accountId, chat.deviceId, {
      chatId: chat.id,
      limit: CONTEXT_LIMITS.messages,
    }),
    seesScheduled ? waitingInChat(accountId, chat.id) : [],
  ]);
  return {
    id: chat.id,
    deviceId: chat.deviceId,
    type: chat.type,
    jid: chat.jid,
    name: chat.name,
    isGroup: chat.isGroup,
    assignee: chat.assignee,
    waitingSince: chat.waitingSince,
    windowClosesAt: chat.windowClosesAt,
    // A channel with no window is always open.
    windowOpen:
      chat.type === "WHATSAPP" ||
      (chat.windowClosesAt !== null &&
        Date.parse(chat.windowClosesAt) > Date.now()),
    transcript: [...messages]
      .reverse()
      .map((message) => transcriptLine(message, CONTEXT_LIMITS.text)),
    scheduled,
  };
}

async function dealsOf(
  accountId: string,
  contactId: string | null,
  dealId: string | undefined,
) {
  if (!contactId) return [];
  const deals = await container
    .resolve(ListContactDealsUseCase)
    .around({ accountId, contactId }, dealId, CONTEXT_LIMITS.deals);
  return deals.map((deal) => ({
    id: deal.id,
    pipelineId: deal.pipelineId,
    pipelineName: deal.pipelineName,
    stageId: deal.stageId,
    stageName: deal.stageName,
    status: deal.status,
    valueCents: deal.valueCents,
    assignee: deal.assignee,
    daysInStage: Math.floor(
      (Date.now() - Date.parse(deal.stageEnteredAt)) / DAY_MS,
    ),
    createdAt: deal.createdAt,
  }));
}

async function historyOf(
  { accountId, features = [...PLATFORM_FEATURES] }: ApiAccess,
  contactId: string,
) {
  const history = await orNull(
    container.resolve(GetContactHistoryUseCase).execute({
      accountId,
      contactId,
      types: readableEventTypes(features),
      channels: channelsFor(features),
      limit: CONTEXT_LIMITS.history,
    }),
  );
  return (history?.events ?? []).map(
    ({ type, actor, pipelineName, payload, occurredAt }) => ({
      type,
      by: actor?.name ?? null,
      pipelineName,
      payload,
      occurredAt,
    }),
  );
}

/** The last e-mails of the campaigns, and what the contact did with each. */
async function emailsOf({ accountId, features }: ApiAccess, contactId: string) {
  if (features && !isFeatureActive(features, "EMAIL_MARKETING")) return [];
  const emails = await orNull(
    container
      .resolve(ListContactEmailsUseCase)
      .execute(accountId, contactId, CONTEXT_LIMITS.emails),
  );
  return (emails ?? []).map(
    ({ campaignId, campaignName, subject, status, sentAt, events, links }) => ({
      campaignId,
      campaignName,
      subject,
      status,
      sentAt,
      events,
      links,
    }),
  );
}

/** What the agent asked for about any of this, and waits for a person. */
async function requestsOf(
  { access, agent }: ToolContext,
  about: { contactId: string | null; dealIds: string[]; chatIds: string[] },
) {
  const readsActions =
    !access.features || isFeatureActive(access.features, "AI_ACTIONS");
  if (!agent || !readsActions) return [];
  const { items } = await container.resolve(ListAiActionsUseCase).execute({
    accountId: access.accountId,
    tab: "pending",
    agentIds: [agent.id],
    limit: OPEN_REQUESTS,
  });
  return items
    .filter(
      ({ contactId, dealId, chatId }) =>
        (contactId !== null && contactId === about.contactId) ||
        (dealId !== null && about.dealIds.includes(dealId)) ||
        (chatId !== null && about.chatIds.includes(chatId)),
    )
    .slice(0, CONTEXT_LIMITS.requests)
    .map(({ id, kind, title, status, dealId, chatId, createdAt }) => ({
      id,
      kind,
      title,
      status,
      dealId,
      chatId,
      createdAt,
    }));
}

/** Everything around one person, to act without calling five tools. */
export const CONTEXT_TOOLS: WhatsAppTool[] = [
  readTool({
    name: "context_get",
    hints: READS,
    output: contextGetOutput,
    title: "Everything around a deal, a contact or a chat",
    description: `What you need before you act, in one call, from a deal, a contact or a chat (pass one id). The contact with its tags and answered custom fields; its deals (${CONTEXT_LIMITS.deals} at most, the one asked for and the open ones first) with stage, value, assignee and days in the stage; the last ${CONTEXT_LIMITS.notes} notes (of the deal asked for, or of all of them) and, from a deal, its answered custom fields; its ${CONTEXT_LIMITS.chats} most recent chats, with assignee, since when it waits, the 24-hour window and the last ${CONTEXT_LIMITS.messages} messages, oldest first, and the messages scheduled in each that still wait; the last ${CONTEXT_LIMITS.history} lines of its history; its last ${CONTEXT_LIMITS.emails} campaign e-mails, with how many times and when each was opened or clicked; and yourRequests, what you asked for about it and still waits for the user. Texts are cut at ${CONTEXT_LIMITS.text} characters. For more: deals_get, contacts_get, messages_list, deals_history.`,
    properties: {
      dealId: { type: "string", description: "From deals_list or my_work." },
      contactId: { type: "string", description: "From contacts_list." },
      chatId: {
        type: "string",
        description: "The id of the chat, not its jid.",
      },
    },
    args: ContextGetArgsSchema,
    run: async (args, context) => {
      const { accountId } = context.access;
      const contactId = await contactOf(accountId, args);
      const reading = container.resolve(GetContactUseCase);
      const contact = !contactId
        ? null
        : args.contactId
          ? await reading.execute(accountId, contactId)
          : await orNull(reading.execute(accountId, contactId));
      const known = contact?.id ?? null;
      const [deals, chats, history, emails, contactFields, dealCustomFields] =
        await Promise.all([
          dealsOf(accountId, known, args.dealId),
          chatsOf(context.access, known, args.chatId),
          known ? historyOf(context.access, known) : [],
          known ? emailsOf(context.access, known) : [],
          known ? answersOf({ kind: "contact", accountId, id: known }) : [],
          args.dealId
            ? answersOf({ kind: "deal", accountId, id: args.dealId })
            : [],
        ]);
      const dealIds = deals.map(({ id }) => id);
      const [notes, yourRequests] = await Promise.all([
        container.resolve(ListDealNotesUseCase).execute({
          accountId,
          dealIds: args.dealId ? [args.dealId] : dealIds,
          limit: CONTEXT_LIMITS.notes,
        }),
        requestsOf(context, {
          contactId: known,
          dealIds,
          chatIds: chats.map(({ id }) => id),
        }),
      ]);
      return untrusted(
        {
          contact: contact && {
            id: contact.id,
            name: contact.name,
            email: contact.email,
            phone: contact.phone?.e164 ?? null,
            instagramUsername: contact.instagramUsername,
            tags: contact.tags,
            customFields: contactFields,
          },
          deals,
          dealCustomFields,
          notes: notes.map((note) => ({
            ...note,
            text: cutText(note.text, CONTEXT_LIMITS.text),
          })),
          chats,
          history,
          emails,
          yourRequests,
        },
        // A line of a transcript has its time and its name before the text.
        CONTEXT_LIMITS.text + 200,
      );
    },
  }),
];
