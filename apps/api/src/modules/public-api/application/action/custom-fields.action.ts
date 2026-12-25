import { ADDS, SETS } from "@modules/public-api/application/service/tool-hints";
import { randomUUID } from "node:crypto";
import { container } from "tsyringe";
import { z } from "zod";
import {
  CUSTOM_FIELD_TYPES,
  MAX_BULK_RECORDS,
  MAX_CUSTOM_FIELDS_PER_TEMPLATE,
  MAX_CUSTOM_FIELD_OPTIONS,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IAgentWorkGateway } from "@modules/ai-actions/domain/provider/agent-work-gateway.interface";
import { contactNotFound } from "@modules/contacts/application/service/contact-errors";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";
import { CreateCustomFieldTemplateDTOSchema } from "@modules/custom-fields/application/dto/custom-field.dto";
import {
  CreateCustomFieldTemplateUseCase,
  GetCustomFieldTemplateUseCase,
} from "@modules/custom-fields/application/use-case/templates";
import { BulkTemplateUseCase } from "@modules/custom-fields/application/use-case/records/bulk-template.use-case";
import {
  customTemplateArchived,
  customTemplateChanged,
} from "@modules/custom-fields/domain/value-object/custom-field-errors";
import { planFields } from "@modules/custom-fields/domain/value-object/custom-field-plan";
import { GetDealUseCase } from "@modules/pipeline/application/use-case/deals";
import { bulkIds } from "@shared/util/bulk";
import { bodyOf, list, names, text } from "./action-body";
import { defineAction } from "./agent-action";

// Agents specify option labels. Generate internal ids only for the validated field plan.
const createArgs = z
  .object({
    name: z.string(),
    description: z.string().optional().nullable(),
    appliesToContacts: z.boolean().optional(),
    appliesToDeals: z.boolean().optional(),
    fields: z
      .array(
        z
          .object({
            label: z.string(),
            type: z.enum(CUSTOM_FIELD_TYPES),
            isRequired: z.boolean().optional(),
            options: z
              .array(z.string())
              .max(MAX_CUSTOM_FIELD_OPTIONS)
              .optional(),
            defaultValue: z
              .union([z.string(), z.number(), z.array(z.string())])
              .nullable()
              .optional(),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_CUSTOM_FIELDS_PER_TEMPLATE),
  })
  .strict()
  .transform(({ fields, ...rest }) => ({
    ...rest,
    fields: fields.map(({ options: labels, defaultValue, ...field }) => {
      const options = labels?.map((label) => ({
        id: randomUUID(),
        label: label.trim(),
      }));
      const optionId = (value: string) =>
        options?.find((o) => o.label === value.trim())?.id ?? "unknown-option";
      return {
        ...field,
        options,
        defaultValue:
          field.type === "OPTION" && typeof defaultValue === "string"
            ? optionId(defaultValue)
            : field.type === "MULTI_OPTION" && Array.isArray(defaultValue)
              ? defaultValue.map(optionId)
              : defaultValue,
      };
    }),
  }))
  .pipe(CreateCustomFieldTemplateDTOSchema);

export const createFieldTemplate = defineAction({
  name: "custom_field_templates_create",
  hints: ADDS,
  title: "Create a custom field template",
  description:
    "Create a reusable contact/deal field template. Automatic linking applies only to future records. Supply option labels for options and their defaults, integer cents for MONETARY, YYYY-MM-DD for DATE and HH:mm for HOUR.",
  properties: {
    name: { type: "string" },
    description: { type: "string" },
    appliesToContacts: { type: "boolean" },
    appliesToDeals: { type: "boolean" },
    fields: {
      type: "array",
      description:
        "Each field needs a label and type. For OPTION or MULTI_OPTION pass unique option labels. Optional isRequired and defaultValue.",
      minItems: 1,
      maxItems: MAX_CUSTOM_FIELDS_PER_TEMPLATE,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "type"],
        properties: {
          label: { type: "string" },
          type: { type: "string", enum: CUSTOM_FIELD_TYPES },
          isRequired: { type: "boolean" },
          options: {
            type: "array",
            items: { type: "string" },
            maxItems: MAX_CUSTOM_FIELD_OPTIONS,
          },
          defaultValue: {
            anyOf: [
              { type: "string" },
              { type: "number" },
              { type: "array", items: { type: "string" } },
            ],
          },
        },
      },
    },
  },
  required: ["name", "fields"],
  args: createArgs,
  plan: async (input, { t }) => {
    planFields([], input.fields);
    return {
      kind: "create_field_template",
      title: t("customFields.create"),
      summary: input.name,
      itemCount: 1,
      body: bodyOf(
        text(input.description),
        text(input.appliesToContacts ? t("customFields.newContacts") : null),
        text(input.appliesToDeals ? t("customFields.newDeals") : null),
        list(
          input.fields.map((f) =>
            [
              f.label + (f.isRequired ? " *" : ""),
              f.type,
              ...f.options.map((o) => o.label),
            ].join(" · "),
          ),
        ),
      ),
    };
  },
  execute: (input, { accountId }) =>
    container
      .resolve(CreateCustomFieldTemplateUseCase)
      .execute({ ...input, accountId }),
});

export const linkFieldTemplate = (kind: "contact" | "deal") =>
  defineAction({
    name: `${kind}s_link_template`,
    hints: SETS,
    title: `Link a custom field template to ${kind}s`,
    description: `Link one active custom field template to up to ${MAX_BULK_RECORDS} ${kind}s by id. Existing answers are preserved. Returns a success count and failures by id. ${kind === "deal" ? "Only in deals that are yours: take one that is with nobody with deals_claim." : ""}`,
    properties: {
      templateId: {
        type: "string",
        description: "From custom_field_templates_list.",
      },
      ids: {
        type: "array",
        minItems: 1,
        maxItems: MAX_BULK_RECORDS,
        items: { type: "string" },
        description: `IDs from ${kind}s_list.`,
      },
    },
    required: ["templateId", "ids"],
    args: z
      .object({
        templateId: z.string().uuid(),
        ids: bulkIds,
        updatedAt: z.string().datetime().optional(),
      })
      .strict(),
    plan: async ({ templateId, ids, updatedAt }, { accountId, t }) => {
      const template = await container
        .resolve(GetCustomFieldTemplateUseCase)
        .execute(accountId, templateId);
      if (template.isArchived) throw customTemplateArchived();
      if (updatedAt && template.updatedAt !== updatedAt)
        throw customTemplateChanged();
      const labels: string[] = [];
      if (kind === "contact") {
        const contacts = await container
          .resolve<IContactsRepository>(DI_TOKENS.ContactsRepository)
          .findAudience(accountId, { contactIds: ids }, MAX_BULK_RECORDS);
        if (contacts.length !== ids.length) throw contactNotFound();
        labels.push(...contacts.map((c) => c.name));
      } else {
        const get = container.resolve(GetDealUseCase);
        for (const id of ids)
          labels.push((await get.execute(accountId, id)).contact.name);
      }
      return {
        kind:
          kind === "contact" ? "link_contact_template" : "link_deal_template",
        title: t(
          kind === "contact" ? "customFields.contacts" : "customFields.deals",
        ),
        summary:
          template.name + " · " + t(`${kind}s.count`, { count: ids.length }),
        itemCount: ids.length,
        body: bodyOf(names(t, labels)),
        frozenArgs: { templateId, ids, updatedAt: template.updatedAt },
      };
    },
    execute: ({ ids, templateId }, { accountId, agentId, origin }) => {
      const work =
        kind === "deal"
          ? container.resolve<IAgentWorkGateway>(DI_TOKENS.AgentWorkGateway)
          : null;
      return container.resolve(BulkTemplateUseCase).execute({
        kind,
        accountId,
        templateId,
        ids,
        action: "link",
        origin,
        beforeEach: work
          ? (id) => work.requireDeal(accountId, id, agentId)
          : undefined,
      });
    },
  });
