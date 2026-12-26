import { BulkOperations } from "@modules/bulk/application/bulk-operations";
import {
  ADDS,
  REMOVES,
  SETS,
} from "@modules/public-api/application/service/tool-hints";
import { setCustomFields } from "./custom-field-values.action";
import { createFieldTemplate, linkFieldTemplate } from "./custom-fields.action";
import { container } from "tsyringe";
import {
  MAX_CONTACTS_PER_BATCH,
  MAX_NEW_TAGS_PER_IMPORT,
  TAG_COLORS,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  contactNotFound,
  tagNotFound,
} from "@modules/contacts/application/service/contact-errors";
import {
  CreateContactUseCase,
  GetContactUseCase,
  UpdateContactUseCase,
} from "@modules/contacts/application/use-case/contacts";
import {
  CreateTagUseCase,
  DeleteTagUseCase,
  ListTagsUseCase,
  UpdateTagUseCase,
} from "@modules/contacts/application/use-case/tags";
import type {
  ContactAudienceMember,
  IContactsRepository,
} from "@modules/contacts/domain/repository/contacts-repository.interface";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import {
  ContactsCreateArgsSchema,
  ContactsDeleteArgsSchema,
  ContactsImportArgsSchema,
  ContactsTagArgsSchema,
  ContactsUpdateArgsSchema,
  TagsCreateArgsSchema,
  TagsDeleteArgsSchema,
  TagsUpdateArgsSchema,
} from "@modules/public-api/application/dto/mcp-crm-tool.dto";
import type { ToolContent } from "@modules/public-api/application/service/tool-answer";
import { bodyOf, fields, names, text } from "./action-body";
import {
  type ActionContext,
  type ActionPlan,
  type AgentAction,
  defineAction,
} from "./agent-action";

const CONTACT_IDS = {
  type: "array",
  minItems: 1,
  maxItems: MAX_CONTACTS_PER_BATCH,
  items: { type: "string" },
  description: "Contact ids, from contacts_list.",
};
const TAG_ID = { type: "string", description: "From tags_list." };
const TAG_IDS = {
  type: "array",
  items: { type: "string" },
  description: "Tag ids, from tags_list. The whole set: it replaces the tags.",
};
const PHONE = {
  type: "object",
  properties: {
    number: { type: "string", description: "In any mask." },
    country: {
      type: "string",
      description: "ISO region to read the number in, e.g. BR.",
    },
  },
  required: ["number"],
  additionalProperties: false,
};
const COLOR = { type: "string", enum: [...TAG_COLORS] };

/** What Pingo itself computed: counts and the caller's own labels. */
const plain = (value: unknown): ToolContent[] => [
  { type: "text", text: JSON.stringify(value) },
];

/** The account's live contacts among the ids: who the call reaches. Ids of
 *  nobody are ignored, as the use cases do; none at all is an error. */
async function reached(
  accountId: string,
  contactIds: string[],
): Promise<ContactAudienceMember[]> {
  const found = await container
    .resolve<IContactsRepository>(DI_TOKENS.ContactsRepository)
    .findAudience(accountId, { contactIds }, MAX_CONTACTS_PER_BATCH);
  if (found.length === 0) throw contactNotFound();
  return found;
}

async function tagsOf(accountId: string, tagIds: string[]) {
  const tags = await container
    .resolve<ITagsRepository>(DI_TOKENS.TagsRepository)
    .findByIds(accountId, tagIds);
  if (tags.length !== tagIds.length) throw tagNotFound();
  return tags;
}

const labelsOf = async (
  accountId: string,
  tagIds: string[] | undefined,
): Promise<string | undefined> =>
  tagIds === undefined
    ? undefined
    : (await tagsOf(accountId, tagIds)).map(({ label }) => label).join(", ");

/** One tag, on or off some contacts: `contacts_tag` and `contacts_untag`. */
async function tagPlan(
  action: "tag" | "untag",
  { contactIds, tagId }: { contactIds: string[]; tagId: string },
  { accountId, t }: ActionContext,
): Promise<ActionPlan> {
  const [[tag], contacts] = await Promise.all([
    tagsOf(accountId, [tagId]),
    reached(accountId, contactIds),
  ]);
  const label = tag?.label ?? "";
  return {
    kind: "apply_tag",
    title: t(`contacts.${action}.title`),
    summary: t(`contacts.${action}.summary`, {
      tag: label,
      contacts: t("contacts.count", { count: contacts.length }),
    }),
    target: { type: "tag", label },
    contactId: contacts.length === 1 ? contacts[0]?.id : null,
    itemCount: contacts.length,
    body: bodyOf(
      fields(
        [t("contacts.field.tag"), label],
        [
          t("contacts.field.contacts"),
          t("contacts.count", { count: contacts.length }),
        ],
      ),
      names(
        t,
        contacts.map(({ name }) => name),
      ),
    ),
  };
}

/** The contact base and its tags. */
export const CONTACTS_ACTIONS: readonly AgentAction[] = [
  createFieldTemplate,
  linkFieldTemplate("contact"),
  setCustomFields("contact"),
  defineAction({
    name: "contacts_create",
    hints: ADDS,
    title: "Create a contact",
    description:
      "Creates one contact. It needs a name and a way to be reached: an email or a phone. An email or a phone another contact already has is refused; use contacts_import to bring a list in without duplicates.",
    properties: {
      name: { type: "string" },
      email: { type: "string" },
      phone: PHONE,
      tagIds: { ...TAG_IDS, description: "Tag ids, from tags_list." },
    },
    required: ["name"],
    args: ContactsCreateArgsSchema,
    plan: async ({ name, email, phone, tagIds }, { accountId, t }) => ({
      kind: "create_contact",
      title: t("contacts.create.title"),
      summary: name,
      target: { type: "contact", label: name },
      itemCount: 1,
      body: bodyOf(
        fields(
          [t("contacts.field.name"), name],
          [t("contacts.field.email"), email],
          [t("contacts.field.phone"), phone?.number],
          [t("contacts.field.tags"), await labelsOf(accountId, tagIds)],
        ),
      ),
    }),
    execute: (args, { accountId, origin }) =>
      container
        .resolve(CreateContactUseCase)
        .execute({ ...args, accountId, origin }),
  }),

  defineAction({
    name: "contacts_update",
    hints: SETS,
    title: "Edit a contact",
    description:
      "Changes a contact's name, email, phone or tags. What is not sent stays; null clears the email or the phone (a contact keeps at least one of the two). tagIds is the whole set: it replaces the contact's tags (to add or remove one tag, use contacts_tag and contacts_untag).",
    properties: {
      contactId: { type: "string", description: "From contacts_list." },
      name: { type: "string" },
      email: { type: ["string", "null"] },
      phone: { anyOf: [PHONE, { type: "null" }] },
      tagIds: TAG_IDS,
    },
    required: ["contactId"],
    args: ContactsUpdateArgsSchema,
    plan: async ({ contactId, ...changes }, { accountId, t }) => {
      const contact = await container
        .resolve(GetContactUseCase)
        .execute(accountId, contactId);
      const empty = t("contacts.field.empty");
      const change = (
        label: string,
        before: string | null | undefined,
        after: string | null | undefined,
      ): [string, string | undefined] => [
        label,
        after === undefined
          ? undefined
          : `${before || empty} → ${after || empty}`,
      ];
      return {
        kind: "edit_contact",
        title: t("contacts.update.title"),
        summary: contact.name,
        target: { type: "contact", label: contact.name },
        contactId,
        itemCount: 1,
        body: bodyOf(
          fields(
            change(t("contacts.field.name"), contact.name, changes.name),
            change(t("contacts.field.email"), contact.email, changes.email),
            change(
              t("contacts.field.phone"),
              contact.phone?.e164,
              changes.phone === undefined
                ? undefined
                : (changes.phone?.number ?? null),
            ),
            change(
              t("contacts.field.tags"),
              contact.tags.map(({ label }) => label).join(", "),
              await labelsOf(accountId, changes.tagIds),
            ),
          ),
        ),
      };
    },
    execute: ({ contactId, ...changes }, { accountId, origin }) =>
      container
        .resolve(UpdateContactUseCase)
        .execute({ ...changes, accountId, id: contactId, origin }),
  }),

  defineAction({
    name: "contacts_import",
    hints: SETS,
    title: "Import contacts",
    description: `Brings up to ${MAX_CONTACTS_PER_BATCH} contacts into the account. Each needs an email or a phone (in any mask; country is the ISO region to read it in, BR by default). A contact that already exists (same email, else same phone) is not duplicated: the import only fills what it lacks and adds tags, so running the same list again is safe. Lines with the same email (else phone) are one contact, and its first line wins. Up to 50 tags per line; missing tags are created, at most ${MAX_NEW_TAGS_PER_IMPORT} per import. Returns an operation id for bulk_operations_get.`,
    properties: {
      contacts: {
        type: "array",
        minItems: 1,
        maxItems: MAX_CONTACTS_PER_BATCH,
        items: {
          type: "object",
          properties: {
            name: { type: "string" },
            email: { type: "string" },
            phone: { type: "string" },
            country: { type: "string", description: "ISO region, e.g. BR." },
            tags: { type: "array", items: { type: "string" } },
          },
          additionalProperties: false,
        },
      },
    },
    required: ["contacts"],
    args: ContactsImportArgsSchema,
    plan: async ({ contacts }, { t }) => {
      const count = t("contacts.count", { count: contacts.length });
      const labels = [...new Set(contacts.flatMap(({ tags }) => tags ?? []))];
      return {
        kind: "import_contacts",
        title: t("contacts.import.title"),
        summary: count,
        target: { type: "contact", label: count },
        itemCount: contacts.length,
        body: bodyOf(
          fields(
            [t("contacts.field.lines"), String(contacts.length)],
            [t("contacts.field.tags"), labels.slice(0, 20).join(", ")],
          ),
          names(
            t,
            contacts.map(
              ({ name, email, phone }) => name || email || phone || "—",
            ),
          ),
        ),
      };
    },
    execute: ({ contacts }, { accountId, agentId, origin }) =>
      container
        .resolve(BulkOperations)
        .importContacts(
          { accountId, agentId, aiActionId: origin.aiActionId },
          contacts,
        ),
    answer: plain,
  }),

  defineAction({
    name: "contacts_tag",
    hints: SETS,
    title: "Tag contacts",
    description:
      "Adds one tag to some contacts. Returns an operation id for bulk_operations_get.",
    properties: { contactIds: CONTACT_IDS, tagId: TAG_ID },
    required: ["contactIds", "tagId"],
    args: ContactsTagArgsSchema,
    plan: (args, context) => tagPlan("tag", args, context),
    execute: (args, { accountId, agentId, origin }) =>
      container
        .resolve(BulkOperations)
        .submit(
          { accountId, agentId, aiActionId: origin.aiActionId },
          { type: "contacts", input: { ...args, action: "addTag" } },
        ),
    answer: plain,
  }),

  defineAction({
    name: "contacts_untag",
    hints: SETS,
    title: "Untag contacts",
    description:
      "Takes one tag off some contacts. Returns an operation id for bulk_operations_get.",
    properties: { contactIds: CONTACT_IDS, tagId: TAG_ID },
    required: ["contactIds", "tagId"],
    args: ContactsTagArgsSchema,
    plan: (args, context) => tagPlan("untag", args, context),
    execute: (args, { accountId, agentId, origin }) =>
      container
        .resolve(BulkOperations)
        .submit(
          { accountId, agentId, aiActionId: origin.aiActionId },
          { type: "contacts", input: { ...args, action: "removeTag" } },
        ),
    answer: plain,
  }),

  defineAction({
    name: "tags_create",
    hints: ADDS,
    title: "Create a tag",
    description:
      "Creates a tag of the account. A label another tag already has, in any case, is refused.",
    properties: { label: { type: "string", maxLength: 40 }, color: COLOR },
    required: ["label", "color"],
    args: TagsCreateArgsSchema,
    plan: async ({ label, color }, { t }) => ({
      kind: "manage_tags",
      title: t("contacts.tagCreate.title"),
      summary: label,
      target: { type: "tag", label },
      body: bodyOf(
        fields(
          [t("contacts.field.tag"), label],
          [t("contacts.field.color"), color],
        ),
      ),
    }),
    execute: (args, { accountId }) =>
      container.resolve(CreateTagUseCase).execute({ ...args, accountId }),
  }),

  defineAction({
    name: "tags_update",
    hints: SETS,
    title: "Rename or recolor a tag",
    description:
      "Changes a tag's label or color, for every contact and deal that has it.",
    properties: {
      tagId: TAG_ID,
      label: { type: "string", maxLength: 40 },
      color: COLOR,
    },
    required: ["tagId"],
    args: TagsUpdateArgsSchema,
    plan: async ({ tagId, label, color }, { accountId, t }) => {
      const [tag] = await tagsOf(accountId, [tagId]);
      const current = tag?.toJSON();
      const renamed = label !== undefined && label !== current?.label;
      return {
        kind: "manage_tags",
        title: t("contacts.tagUpdate.title"),
        summary: renamed
          ? `${current?.label} → ${label}`
          : (current?.label ?? null),
        target: { type: "tag", label: current?.label ?? "" },
        body: bodyOf(
          fields(
            [
              t("contacts.field.tag"),
              renamed ? `${current?.label} → ${label}` : current?.label,
            ],
            [
              t("contacts.field.color"),
              color && color !== current?.color
                ? `${current?.color} → ${color}`
                : undefined,
            ],
          ),
        ),
      };
    },
    execute: ({ tagId, ...changes }, { accountId }) =>
      container
        .resolve(UpdateTagUseCase)
        .execute({ ...changes, accountId, id: tagId }),
  }),

  defineAction({
    name: "tags_delete",
    hints: REMOVES,
    title: "Delete a tag",
    description:
      "Deletes a tag for good: every contact and deal loses it. Nothing else changes for them.",
    properties: { tagId: TAG_ID },
    required: ["tagId"],
    args: TagsDeleteArgsSchema,
    plan: async ({ tagId }, { accountId, t }) => {
      const tag = (
        await container.resolve(ListTagsUseCase).execute(accountId)
      ).find(({ id }) => id === tagId);
      if (!tag) throw tagNotFound();
      const contacts = t("contacts.count", { count: tag.contactCount });
      return {
        kind: "manage_tags",
        title: t("contacts.tagDelete.title"),
        summary: t("contacts.tagDelete.summary", {
          tag: tag.label,
          contacts,
        }),
        target: { type: "tag", label: tag.label },
        itemCount: tag.contactCount,
        body: bodyOf(
          fields(
            [t("contacts.field.tag"), tag.label],
            [t("contacts.field.contacts"), contacts],
          ),
          text(t("contacts.tagDelete.warning")),
        ),
      };
    },
    execute: async ({ tagId }, { accountId }) => {
      await container.resolve(DeleteTagUseCase).execute(accountId, tagId);
      return { deleted: true };
    },
    answer: plain,
  }),

  defineAction({
    name: "contacts_delete",
    hints: REMOVES,
    title: "Delete contacts",
    description:
      "Deletes contacts for good, with their chats and their deals. Nothing brings them back: what the person sends afterwards is dropped. Returns an operation id for bulk_operations_get.",
    properties: { contactIds: CONTACT_IDS },
    required: ["contactIds"],
    args: ContactsDeleteArgsSchema,
    plan: async ({ contactIds }, { accountId, t }) => {
      const contacts = await reached(accountId, contactIds);
      const count = t("contacts.count", { count: contacts.length });
      const [only] = contacts;
      const one = contacts.length === 1 && only ? only : null;
      return {
        kind: "delete_contacts",
        title: t("contacts.delete.title"),
        summary: one?.name ?? count,
        target: { type: "contact", label: one?.name ?? count },
        contactId: one?.id ?? null,
        itemCount: contacts.length,
        body: bodyOf(
          fields([t("contacts.field.contacts"), count]),
          names(
            t,
            contacts.map(({ name }) => name),
          ),
          text(t("contacts.delete.warning")),
        ),
      };
    },
    execute: (args, { accountId, agentId, origin }) =>
      container
        .resolve(BulkOperations)
        .submit(
          { accountId, agentId, aiActionId: origin.aiActionId },
          { type: "contacts", input: { ...args, action: "delete" } },
        ),
    answer: plain,
  }),
];
