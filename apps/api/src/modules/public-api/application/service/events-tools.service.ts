import { eventsListOutput } from "./agent-outputs";
import { READS } from "@modules/public-api/application/service/tool-hints";
import { container } from "tsyringe";
import {
  ACCOUNT_EVENT_TYPES,
  channelsFor,
  HISTORY_EVENT_TYPES,
  PLATFORM_FEATURES,
  readableEventTypes,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAccountEventFeedRepository } from "@modules/activity/domain/repository/account-event-feed-repository.interface";
import { toEventMessage } from "@modules/activity/domain/value-object/event-message";
import {
  EventsListArgsSchema,
  MAX_EVENTS_PAGE,
} from "@modules/public-api/application/dto/mcp-events-tool.dto";
import { readTool } from "./read-tool.builder";
import { untrusted } from "./tool-answer";
import type { WhatsAppTool } from "./whatsapp-tools.service";

/** What happened in the account, in order: the same events, with the same
 *  body, that its webhooks deliver. */
export const EVENTS_TOOLS: WhatsAppTool[] = [
  readTool({
    name: "events_list",
    hints: READS,
    output: eventsListOutput,
    title: "What happened in the account",
    description: `Lists what happened to contacts, deals, chats and e-mail campaigns, and what agents asked for, the oldest first: who did it, when, and the ids of what it is about, never the text of a message. Without after, the newest ones. To follow the account, keep cursor and pass it back as after; with hasMore true, call again at once. Filter by types, contact, deal, or batchId (the records of one mass operation). Only of the modules this connection reads. 50 events by default, ${MAX_EVENTS_PAGE} at most.`,
    properties: {
      after: {
        type: "integer",
        minimum: 0,
        description: "The cursor of the last answer. 0 reads from the start.",
      },
      types: {
        type: "array",
        items: { type: "string", enum: [...ACCOUNT_EVENT_TYPES] },
        description:
          "By default, only history events are returned. Request chat.message_*, scheduled_message.*, email.*, email_campaign.* and chats.waiting by their exact names.",
      },
      contactId: { type: "string", description: "From contacts_list." },
      dealId: { type: "string", description: "From deals_list." },
      batchId: {
        type: "string",
        description: "From the data of an event.",
      },
      limit: { type: "integer", minimum: 1, maximum: MAX_EVENTS_PAGE },
    },
    args: EventsListArgsSchema,
    run: async ({ types, ...filter }, { access }) => {
      const feed = container.resolve<IAccountEventFeedRepository>(
        DI_TOKENS.AccountEventFeedRepository,
      );
      const features = access.features ?? PLATFORM_FEATURES;
      const readable = readableEventTypes(features);
      // Read before the page: a short page has seen everything up to it.
      const newest = await feed.lastSeq(access.accountId);
      const events = await feed.list(access.accountId, {
        ...filter,
        types: readable.filter((type) =>
          (types ?? HISTORY_EVENT_TYPES).some((wanted) => wanted === type),
        ),
        channels: channelsFor(features),
      });
      const isFull = events.length === filter.limit;
      const last = events.at(-1)?.seq ?? 0;
      return untrusted({
        events: events.map((event) => toEventMessage(event, event.seq)),
        cursor: isFull ? last : Math.max(last, newest, filter.after ?? 0),
        hasMore: isFull && filter.after !== undefined,
      });
    },
  }),
];
