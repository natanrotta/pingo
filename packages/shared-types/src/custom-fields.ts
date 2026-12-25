// ------------------------------------------------------------------
// Custom fields — models of fields, linked to contacts and to deals.
// ------------------------------------------------------------------

export const CUSTOM_FIELD_TYPES = [
  "TEXT",
  "RICH_TEXT",
  "NUMBER",
  "MONETARY",
  "PHONE",
  "OPTION",
  "MULTI_OPTION",
  "DATE",
  "HOUR",
] as const;

export type CustomFieldType = (typeof CUSTOM_FIELD_TYPES)[number];

/** The most models a contact or a deal has, and so the most that apply by
 *  themselves to each. */
export const MAX_CUSTOM_TEMPLATES_PER_RECORD = 5;
export const MAX_CUSTOM_TEMPLATES_PER_ACCOUNT = 100;
export const MAX_CUSTOM_FIELDS_PER_TEMPLATE = 60;
export const MAX_CUSTOM_FIELD_OPTIONS = 100;
export const MAX_CUSTOM_TEMPLATE_NAME_LENGTH = 80;
export const MAX_CUSTOM_TEMPLATE_DESCRIPTION_LENGTH = 500;
export const MAX_CUSTOM_FIELD_LABEL_LENGTH = 120;
export const MAX_CUSTOM_FIELD_TEXT_LENGTH = 5_000;
export const MAX_CUSTOM_FIELD_RICH_TEXT_LENGTH = 20_000;
/** Of a number, either side of zero. */
export const MAX_CUSTOM_FIELD_NUMBER = 999_999_999_999_999;
/** Of money, in cents. */
export const MAX_CUSTOM_FIELD_CENTS = 9_999_999_999_999;

/** An answer, by the field's type. `TEXT`: plain text. `RICH_TEXT`: HTML.
 *  `NUMBER`: a number. `MONETARY`: integer cents. `PHONE`: E.164
 *  (`+5548991023381`). `OPTION`: the option's id. `MULTI_OPTION`: ids, at
 *  least one. `DATE`: `YYYY-MM-DD`. `HOUR`: `HH:MM`. */
export type CustomFieldValue = string | number | string[];

/** Answers by field id; `null` clears one. */
export type CustomFieldValuesDTO = Record<string, CustomFieldValue | null>;

export interface CustomFieldOptionDTO {
  id: string;
  label: string;
  /** Removed from the field: shown where it was picked, never offered. */
  isArchived: boolean;
}

export interface CustomFieldDTO {
  id: string;
  label: string;
  type: CustomFieldType;
  options: CustomFieldOptionDTO[];
  isRequired: boolean;
  defaultValue: CustomFieldValue | null;
}

/** `GET /custom-fields/templates` item, by name. */
export interface CustomFieldTemplateDTO {
  id: string;
  name: string;
  description: string | null;
  /** Linked by itself to every new contact, whatever creates it. */
  appliesToContacts: boolean;
  appliesToDeals: boolean;
  /** Out of use: linked to nothing new, and off the screen of the records that
   *  have it. Their answers stay stored and are back with it. */
  isArchived: boolean;
  /** In order. */
  fields: CustomFieldDTO[];
  updatedAt: string;
}

export interface CustomFieldWithAnswersDTO extends CustomFieldDTO {
  /** Contacts and deals that answered it. */
  answerCount: number;
}

/** `GET /custom-fields/templates/:id` 200, and what a save answers. */
export interface CustomFieldTemplateDetailDTO extends Omit<
  CustomFieldTemplateDTO,
  "fields"
> {
  fields: CustomFieldWithAnswersDTO[];
  /** Records it is linked to now. */
  contactCount: number;
  dealCount: number;
  /** Of those, the ones with an earlier version of it. */
  outdatedCount: number;
  /** Records it was taken out of, which keep what they answered. Deleting it
   *  erases that too. */
  unlinkedCount: number;
  /** Its last version on the way to the records that have an earlier one.
   *  `null` when nothing is. `FAILED` stops until it is asked for again. */
  rollout: CustomFieldRollout | null;
}

export type CustomFieldRollout = "RUNNING" | "FAILED";

export interface SaveCustomFieldDTO {
  /** Of a field the model has; absent on a new one. */
  id?: string;
  label: string;
  /** Another type makes it another field, with an id of its own: the answers
   *  stay with the one it was. */
  type: CustomFieldType;
  /** Only for the two option types, in order. The client makes the id of a
   *  new one (a UUID); one the field had and is not here is archived, and
   *  sending an archived one brings it back. */
  options?: { id: string; label: string }[];
  isRequired?: boolean;
  defaultValue?: CustomFieldValue | null;
}

/** `POST /custom-fields/templates` body. Answers 201 with the detail. */
export interface CreateCustomFieldTemplateRequestDTO {
  name: string;
  description?: string | null;
  appliesToContacts?: boolean;
  appliesToDeals?: boolean;
  /** In order. */
  fields: SaveCustomFieldDTO[];
}

/** `PUT /custom-fields/templates/:id` body: the whole model. A field it does
 *  not name leaves it. The records it is linked to keep the version they have,
 *  unless `applyToLinked`: a job then takes this one to them.
 *  `POST …/:id/apply` asks for the same without a save, `POST …/:id/archive`
 *  and `POST …/:id/unarchive` take it out of use and back; the three answer
 *  the detail. `DELETE …/:id` answers 204 with the model gone from everywhere;
 *  a job then erases what the records answered. */
export interface UpdateCustomFieldTemplateRequestDTO extends CreateCustomFieldTemplateRequestDTO {
  /** As last read: 409 `CUSTOM_FIELD_TEMPLATE_CHANGED` when it is another. */
  updatedAt: string;
  /** Default: false. */
  applyToLinked?: boolean;
}

export interface RecordCustomFieldDTO extends Omit<
  CustomFieldDTO,
  "defaultValue"
> {
  value: CustomFieldValue | null;
  /** Answered here, and not in the version the record has: read only. */
  isArchived: boolean;
}

/** A model as the record has it: the version it was linked with, without the
 *  fields taken out of this record. */
export interface RecordCustomTemplateDTO {
  id: string;
  name: string;
  description: string | null;
  /** The model has a later version. */
  isOutdated: boolean;
  fields: RecordCustomFieldDTO[];
}

/** `GET /contacts/:id/custom-fields` and
 *  `GET /pipeline/deals/:id/custom-fields` 200, and what linking
 *  (`PUT …/templates/:templateId`), unlinking (`DELETE`), moving to the last
 *  version (`PUT …/templates/:templateId/version`), taking out one field
 *  (`DELETE …/templates/:templateId/fields/:fieldId`) and answering
 *  (`PUT …/values`) give back. */
export interface RecordCustomFieldsDTO {
  /** In the order they were linked, without the archived ones. */
  templates: RecordCustomTemplateDTO[];
}

/** `PUT …/custom-fields/values` body: the fields it does not name stay. */
export interface SaveCustomFieldValuesRequestDTO {
  values: CustomFieldValuesDTO;
}

/** The custom fields of a record being created. The models are exactly these:
 *  one that applies by itself and is not here stays out. Every required field
 *  must be answered (422 `CUSTOM_FIELD_REQUIRED`). Absent, the models that
 *  apply by themselves are linked with their default values. */
export interface NewRecordCustomFieldsDTO {
  templateIds: string[];
  values: CustomFieldValuesDTO;
}
