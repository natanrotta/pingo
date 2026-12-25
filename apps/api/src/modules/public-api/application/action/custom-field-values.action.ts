import { container } from "tsyringe";
import { z } from "zod";
import {
  type CustomFieldValuesDTO,
  MAX_CUSTOM_FIELDS_PER_TEMPLATE,
  type RecordCustomFieldsDTO,
} from "@pingo/shared-types";
import { GetContactUseCase } from "@modules/contacts/application/use-case/contacts";
import {
  GetRecordCustomFieldsUseCase,
  SaveCustomFieldValuesUseCase,
} from "@modules/custom-fields/application/use-case/records";
import { planAnswers } from "@modules/custom-fields/domain/value-object/custom-answers";
import { GetDealUseCase } from "@modules/pipeline/application/use-case/deals";
import type { Translate } from "@modules/public-api/application/service/account-language.service";
import {
  customFieldsOf,
  readableAnswer,
} from "@modules/public-api/application/service/record-fields.service";
import { wholeUntrusted } from "@modules/public-api/application/service/tool-answer";
import { SETS } from "@modules/public-api/application/service/tool-hints";
import { bodyOf, fields as fieldsBlock } from "./action-body";
import { defineAction } from "./agent-action";

type Kind = "contact" | "deal";

const argsSchema = z
  .object({
    id: z.string().uuid(),
    fields: z
      .array(
        z
          .object({
            fieldId: z.string().uuid(),
            value: z
              .union([z.string(), z.number(), z.array(z.string())])
              .nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_CUSTOM_FIELDS_PER_TEMPLATE)
      .refine(
        (all) => new Set(all.map(({ fieldId }) => fieldId)).size === all.length,
        { message: "Repeated field" },
      ),
  })
  .strict();

type Answers = z.output<typeof argsSchema>["fields"];

/** By label, as it was read: the ids are Pingo's. An option that does not
 *  exist goes as it came, and the field refuses it. */
const valuesOf = (
  { templates }: RecordCustomFieldsDTO,
  answers: Answers,
): CustomFieldValuesDTO => {
  const known = new Map(
    templates.flatMap(({ fields }) => fields.map((field) => [field.id, field])),
  );
  return Object.fromEntries(
    answers.map(({ fieldId, value }) => {
      const field = known.get(fieldId);
      // An option archived since is still an answer where it was given.
      const kept = [field?.value ?? []].flat();
      const idOf = (label: string) =>
        field?.options.find(
          ({ id, label: own, isArchived }) =>
            own === label.trim() && (!isArchived || kept.includes(id)),
        )?.id ?? label;
      if (field?.type === "OPTION" && typeof value === "string") {
        return [fieldId, idOf(value)];
      }
      if (field?.type === "MULTI_OPTION" && Array.isArray(value)) {
        return [fieldId, value.map(idOf)];
      }
      return [fieldId, value];
    }),
  );
};

const recordOf = (kind: Kind, accountId: string, id: string) => ({
  kind,
  accountId,
  id,
});

/** Who the fields are of, in the words of the history. */
async function aboutRecord(kind: Kind, accountId: string, id: string) {
  if (kind === "contact") {
    const { name } = await container
      .resolve(GetContactUseCase)
      .execute(accountId, id);
    return { contactId: id, target: { type: kind, label: name } };
  }
  const deal = await container.resolve(GetDealUseCase).execute(accountId, id);
  return {
    dealId: id,
    contactId: deal.contact.id,
    pipelineId: deal.pipelineId,
    target: { type: kind, label: deal.contact.name },
  };
}

/** Before and after of each field the call names. */
const changesOf = (
  current: RecordCustomFieldsDTO,
  values: CustomFieldValuesDTO,
  t: Translate,
) => {
  const all = current.templates.flatMap(({ fields }) => fields);
  // Refused here, before anybody is asked: a field that is not of the record,
  // or an answer that does not fit it.
  const writes = planAnswers(
    all,
    values,
    new Map(
      all.flatMap(({ id, value }) => (value === null ? [] : [[id, value]])),
    ),
  );
  const shown = (
    field: (typeof all)[number],
    value: (typeof writes)[number]["value"],
  ) => {
    const answer = readableAnswer(field, value);
    if (answer === null) return t("customFields.empty");
    if (field.type === "MONETARY") return (Number(answer) / 100).toFixed(2);
    return Array.isArray(answer) ? answer.join(", ") : String(answer);
  };
  return writes.flatMap(({ fieldId, value }): [string, string][] => {
    const field = all.find(({ id }) => id === fieldId);
    return field
      ? [[field.label, `${shown(field, field.value)} → ${shown(field, value)}`]]
      : [];
  });
};

/** The answers of a contact's or a deal's custom fields. */
export const setCustomFields = (kind: Kind) =>
  defineAction({
    name: `${kind}s_set_fields`,
    title: `Fill in a ${kind}'s custom fields`,
    description: `Writes the answers of the custom fields a ${kind} has, by the fieldId that ${kind}s_get returns in customFields. The fields you do not name stay as they are; null clears one. For OPTION pass the label of one option, for MULTI_OPTION a list of labels, for MONETARY integer cents, for DATE YYYY-MM-DD, for HOUR HH:mm, for PHONE the number with + and the country code. To give the ${kind} more fields, use ${kind}s_link_template.`,
    hints: SETS,
    properties: {
      [`${kind}Id`]: { type: "string", description: `From ${kind}s_list.` },
      fields: {
        type: "array",
        minItems: 1,
        maxItems: MAX_CUSTOM_FIELDS_PER_TEMPLATE,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["fieldId", "value"],
          properties: {
            fieldId: { type: "string" },
            value: {
              anyOf: [
                { type: "string" },
                { type: "number" },
                { type: "array", items: { type: "string" } },
                { type: "null" },
              ],
            },
          },
        },
      },
    },
    required: [`${kind}Id`, "fields"],
    args: z.preprocess((raw) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
      const { [`${kind}Id`]: id, ...rest } = raw as Record<string, unknown>;
      return { id, ...rest };
    }, argsSchema),
    plan: async ({ id, fields }, { accountId, t }) => {
      const about = await aboutRecord(kind, accountId, id);
      const current = await container
        .resolve(GetRecordCustomFieldsUseCase)
        .execute(recordOf(kind, accountId, id));
      return {
        ...about,
        kind: kind === "contact" ? "fill_contact_fields" : "fill_deal_fields",
        title: t(
          kind === "contact"
            ? "customFields.fillContact"
            : "customFields.fillDeal",
        ),
        summary: about.target.label,
        itemCount: 1,
        body: bodyOf(
          fieldsBlock(...changesOf(current, valuesOf(current, fields), t)),
        ),
      };
    },
    answer: wholeUntrusted,
    execute: async ({ id, fields }, { accountId, origin }) => {
      const record = recordOf(kind, accountId, id);
      const current = await container
        .resolve(GetRecordCustomFieldsUseCase)
        .execute(record);
      await container
        .resolve(SaveCustomFieldValuesUseCase)
        .execute(record, { values: valuesOf(current, fields) }, origin);
      return { [`${kind}Id`]: id, customFields: await customFieldsOf(record) };
    },
  });
