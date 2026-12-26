import {
  contactsGetOutput,
  contactsListOutput,
  tagsListOutput,
} from "./crm-outputs";
import { READS } from "@modules/public-api/application/service/tool-hints";
import { container } from "tsyringe";
import { z } from "zod";
import {
  CONTACT_EMAIL_FILTERS,
  PLATFORM_FEATURES,
  TAG_MATCHES,
} from "@pingo/shared-types";
import { ListContactsDTOSchema } from "@modules/contacts/application/dto/contact.dto";
import {
  GetContactUseCase,
  ListContactsUseCase,
} from "@modules/contacts/application/use-case/contacts";
import { ListTagsUseCase } from "@modules/contacts/application/use-case/tags";
import { ListContactChatsUseCase } from "@modules/conversations/application/use-case/conversations";
import { ListContactDealsUseCase } from "@modules/pipeline/application/use-case/deals";
import { ContactsGetArgsSchema } from "@modules/public-api/application/dto/mcp-crm-tool.dto";
import { ForbiddenError } from "@shared/error";
import { customFieldsOf } from "./record-fields.service";
import { readTool } from "./read-tool.builder";
import { wholeUntrusted } from "./tool-answer";
import type { WhatsAppTool } from "./whatsapp-tools.service";

/** The chats and the deals `contacts_get` brings along, of each. */
const RELATED = 20;

/** The contact first: one that is not the account's has no chats or deals
 *  to look for. */
async function contactWithWork(accountId: string, contactId: string) {
  const contact = await container
    .resolve(GetContactUseCase)
    .execute(accountId, contactId);
  const [chats, deals, customFields] = await Promise.all([
    container
      .resolve(ListContactChatsUseCase)
      .execute({ accountId, contactId, limit: RELATED }),
    container
      .resolve(ListContactDealsUseCase)
      .execute({ accountId, contactId, limit: RELATED }),
    customFieldsOf({ kind: "contact", accountId, id: contactId }),
  ]);
  return wholeUntrusted({ contact, customFields, chats, deals });
}

const NoArgsSchema = z.object({}).strict();

/**
 * The account's contacts, for an agent to read. They belong to the account,
 * not to the token's device. What changes them is an action
 * (`action/contacts.action.ts`): it goes through the agent's policy.
 */
export const CONTACTS_TOOLS: WhatsAppTool[] = [
  readTool({
    name: "contacts_list",
    hints: READS,
    output: contactsListOutput,
    title: "List contacts",
    description:
      "Lists the account's contacts, newest first, with their tags and the total that match. Search finds part of a name, an email or a phone. Pass nextCursor back as cursor for the next page.",
    properties: {
      search: { type: "string" },
      tagIds: {
        type: "array",
        items: { type: "string" },
        description: "Tag ids, from tags_list.",
      },
      tagMatch: {
        type: "string",
        enum: [...TAG_MATCHES],
        description: "any (default): one of the tags; all: every one.",
      },
      email: { type: "string", enum: [...CONTACT_EMAIL_FILTERS] },
      createdFrom: {
        type: "string",
        description: "Created from this instant on: ISO 8601 with offset.",
      },
      createdTo: {
        type: "string",
        description: "Created up to this instant: ISO 8601 with offset.",
      },
      campaigns: {
        type: "object",
        description:
          "E-mail campaigns: a recipient of every one of participated and of none of notParticipated, who opened every one of opened and clicked in every one of clicked.",
        properties: {
          participated: { type: "array", items: { type: "string" } },
          notParticipated: { type: "array", items: { type: "string" } },
          opened: { type: "array", items: { type: "string" } },
          clicked: { type: "array", items: { type: "string" } },
        },
        additionalProperties: false,
      },
      cursor: { type: "string" },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    },
    args: ListContactsDTOSchema,
    run: async (args, { access }) => {
      const features = access.features ?? PLATFORM_FEATURES;
      if (args.campaigns && !features.includes("EMAIL_MARKETING")) {
        throw new ForbiddenError("Campaign filters unavailable");
      }
      return wholeUntrusted(
        await container
          .resolve(ListContactsUseCase)
          .execute({ ...args, accountId: access.accountId }),
      );
    },
  }),

  readTool({
    name: "contacts_get",
    hints: READS,
    output: contactsGetOutput,
    title: "Get a contact",
    description: `One contact of the account by its id: name, email, phone, Instagram username and tags; its custom fields with their answers (contacts_set_fields writes them); its chats (id, device, last message time, assignee), the one with the newest message first; and its deals in every pipeline (id, pipeline, stage, status, assignee), the newest first. ${RELATED} of each at most.`,
    properties: {
      contactId: { type: "string", description: "From contacts_list." },
    },
    required: ["contactId"],
    args: ContactsGetArgsSchema,
    run: async ({ contactId }, { access }) =>
      contactWithWork(access.accountId, contactId),
  }),

  readTool({
    name: "tags_list",
    hints: READS,
    output: tagsListOutput,
    title: "List tags",
    description: "Lists the account's tags, with how many contacts each has.",
    properties: {},
    args: NoArgsSchema,
    run: async (_args, { access }) =>
      wholeUntrusted(
        await container.resolve(ListTagsUseCase).execute(access.accountId),
      ),
  }),
];
