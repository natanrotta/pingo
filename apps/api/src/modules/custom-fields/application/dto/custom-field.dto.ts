import { z } from "zod";
import {
  CUSTOM_FIELD_TYPES,
  MAX_CUSTOM_FIELD_LABEL_LENGTH,
  MAX_CUSTOM_FIELD_OPTIONS,
  MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH,
  MAX_CUSTOM_FIELDS_PER_TEMPLATE,
  MAX_CUSTOM_TEMPLATE_DESCRIPTION_LENGTH,
  MAX_CUSTOM_TEMPLATE_NAME_LENGTH,
  MAX_CUSTOM_TEMPLATES_PER_RECORD,
} from "@pingo/shared-types";

/** Every answer a record can have. */
const MAX_VALUES =
  MAX_CUSTOM_TEMPLATES_PER_RECORD * MAX_CUSTOM_FIELDS_PER_TEMPLATE;

const isUnique = (values: string[]): boolean =>
  new Set(values).size === values.length;

/** Any shape an answer has: the use case checks it against its field. */
const valueField = z
  .union([
    z.string().max(MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH),
    z.number().finite(),
    z.array(z.string().uuid()).max(MAX_CUSTOM_FIELD_OPTIONS),
  ])
  .nullable();

const valuesField = z
  .record(z.string().uuid(), valueField)
  .refine((values) => Object.keys(values).length <= MAX_VALUES, {
    message: "Too many values",
  });

const optionsField = z
  .array(
    z
      .object({
        id: z.string().uuid(),
        label: z.string().trim().min(1).max(MAX_CUSTOM_FIELD_LABEL_LENGTH),
      })
      .strict(),
  )
  .max(MAX_CUSTOM_FIELD_OPTIONS)
  .refine(
    (options) =>
      isUnique(options.map(({ id }) => id)) &&
      isUnique(options.map(({ label }) => label.toLowerCase())),
    { message: "Repeated option" },
  );

const fieldSchema = z
  .object({
    id: z.string().uuid().optional(),
    label: z.string().trim().min(1).max(MAX_CUSTOM_FIELD_LABEL_LENGTH),
    type: z.enum(CUSTOM_FIELD_TYPES),
    options: optionsField.default([]),
    isRequired: z.boolean().default(false),
    defaultValue: valueField.default(null),
  })
  .strict()
  .refine(
    ({ type, options }) =>
      (type !== "OPTION" && type !== "MULTI_OPTION") || options.length > 0,
    { message: "A field of options needs one", path: ["options"] },
  );

const templateFields = {
  name: z.string().trim().min(1).max(MAX_CUSTOM_TEMPLATE_NAME_LENGTH),
  description: z
    .string()
    .trim()
    .max(MAX_CUSTOM_TEMPLATE_DESCRIPTION_LENGTH)
    .nullable()
    .default(null)
    .transform((value) => value || null),
  appliesToContacts: z.boolean().default(false),
  appliesToDeals: z.boolean().default(false),
  fields: z
    .array(fieldSchema)
    .min(1)
    .max(MAX_CUSTOM_FIELDS_PER_TEMPLATE)
    .refine(
      (fields) => isUnique(fields.flatMap(({ id }) => (id ? [id] : []))),
      { message: "Repeated field" },
    ),
};

export const CreateCustomFieldTemplateDTOSchema = z
  .object(templateFields)
  .strict();

export type CreateCustomFieldTemplateDTO = z.infer<
  typeof CreateCustomFieldTemplateDTOSchema
>;

export const UpdateCustomFieldTemplateDTOSchema = z
  .object({
    ...templateFields,
    updatedAt: z
      .string()
      .datetime()
      .transform((value) => new Date(value)),
    applyToLinked: z.boolean().default(false),
  })
  .strict();

export type UpdateCustomFieldTemplateDTO = z.infer<
  typeof UpdateCustomFieldTemplateDTOSchema
>;

export const SaveCustomFieldValuesDTOSchema = z
  .object({ values: valuesField })
  .strict();

export type SaveCustomFieldValuesDTO = z.infer<
  typeof SaveCustomFieldValuesDTOSchema
>;

export const RecordTemplateParamsSchema = z.object({
  id: z.string().uuid(),
  templateId: z.string().uuid(),
});

export const RecordTemplateFieldParamsSchema =
  RecordTemplateParamsSchema.extend({ fieldId: z.string().uuid() });

/** `customFields` of a contact or a deal being created. */
export const NewRecordCustomFieldsDTOSchema = z
  .object({
    templateIds: z
      .array(z.string().uuid())
      .max(MAX_CUSTOM_TEMPLATES_PER_RECORD)
      .refine(isUnique, { message: "Repeated template" }),
    values: valuesField,
  })
  .strict();

export type NewRecordCustomFieldsDTO = z.infer<
  typeof NewRecordCustomFieldsDTOSchema
>;
