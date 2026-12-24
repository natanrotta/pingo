import type { CustomFieldType } from "@pingo/shared-types";
import type {
  CreateTemplateInput,
  CustomField,
  CustomFieldOption,
  CustomFieldTemplateDetail,
  CustomFieldValue,
} from "@/modules/custom-fields/domain/entities/CustomField";
import { hasOptions, isBlank, isValidValue } from "./fieldValue";

export interface FieldDraft {
  /** Of the row, new or not. */
  key: string;
  /** Of a saved field. */
  id?: string;
  label: string;
  type: CustomFieldType;
  /** Of a saved field: with another type, it is saved as a new one. */
  savedType?: CustomFieldType;
  /** Offered now, in order. */
  options: { id: string; label: string }[];
  /** Taken out of the field: the same label brings one back. */
  archived: CustomFieldOption[];
  isRequired: boolean;
  defaultValue: CustomFieldValue | null;
  /** Records that answered it. */
  answerCount: number;
}

export interface TemplateDraft {
  name: string;
  description: string;
  appliesToContacts: boolean;
  appliesToDeals: boolean;
  fields: FieldDraft[];
}

/** i18n keys (namespace `customFields`) of what is wrong. */
export interface TemplateErrors {
  name?: string;
  fields?: string;
}
export interface FieldErrors {
  label?: string;
  options?: string;
  value?: string;
}

/** `crypto.randomUUID` only exists over HTTPS or on localhost. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0"));
  return [
    hex.slice(0, 4),
    hex.slice(4, 6),
    hex.slice(6, 8),
    hex.slice(8, 10),
    hex.slice(10),
  ]
    .map((part) => part.join(""))
    .join("-");
}

export const newField = (): FieldDraft => ({
  key: newId(),
  label: "",
  type: "TEXT",
  options: [],
  archived: [],
  isRequired: false,
  defaultValue: null,
  answerCount: 0,
});

export const emptyTemplate = (): TemplateDraft => ({
  name: "",
  description: "",
  appliesToContacts: false,
  appliesToDeals: false,
  fields: [],
});

export const draftOfTemplate = (
  template: CustomFieldTemplateDetail,
): TemplateDraft => ({
  name: template.name,
  description: template.description ?? "",
  appliesToContacts: template.appliesToContacts,
  appliesToDeals: template.appliesToDeals,
  fields: template.fields.map((field) => ({
    key: field.id,
    id: field.id,
    label: field.label,
    type: field.type,
    savedType: field.type,
    options: field.options
      .filter(({ isArchived }) => !isArchived)
      .map(({ id, label }) => ({ id, label })),
    archived: field.options.filter(({ isArchived }) => isArchived),
    isRequired: field.isRequired,
    defaultValue: field.defaultValue,
    answerCount: field.answerCount,
  })),
});

const sameLabel = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

/** `false` when the label is blank or already there. */
export const canAddOption = (field: FieldDraft, label: string): boolean =>
  label.trim() !== "" &&
  !field.options.some((option) => sameLabel(option.label, label));

/** A new option, or the archived one of the same label: who had picked it
 *  has it again. */
export function addOption(field: FieldDraft, label: string): FieldDraft {
  if (!canAddOption(field, label)) return field;
  const archived = field.archived.find(
    (option) =>
      sameLabel(option.label, label) &&
      !field.options.some(({ id }) => id === option.id),
  );
  return {
    ...field,
    options: [
      ...field.options,
      { id: archived?.id ?? newId(), label: label.trim() },
    ],
  };
}

/** The option leaves as an archived one, so that adding it back before the
 *  save is not another option. */
export function removeOption(field: FieldDraft, id: string): FieldDraft {
  const { defaultValue } = field;
  const removed = field.options.find((option) => option.id === id);
  const rest = Array.isArray(defaultValue)
    ? defaultValue.filter((value) => value !== id)
    : defaultValue === id
      ? null
      : defaultValue;
  return {
    ...field,
    options: field.options.filter((option) => option.id !== id),
    archived: removed
      ? [{ ...removed, isArchived: true }, ...field.archived]
      : field.archived,
    defaultValue: isBlank(rest) ? null : rest,
  };
}

/** Another type starts with no default; the two option types share options. */
export const changeType = (
  field: FieldDraft,
  type: CustomFieldType,
): FieldDraft => ({
  ...field,
  type,
  defaultValue: null,
  options: hasOptions(type) ? field.options : [],
});

export function moveField(
  fields: FieldDraft[],
  from: number,
  to: number,
): FieldDraft[] {
  if (to < 0 || to >= fields.length) return fields;
  const next = [...fields];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return next;
}

/** What stops a field from joining the template. */
export function fieldErrorsOf(field: FieldDraft): FieldErrors {
  const errors: FieldErrors = {};
  if (!field.label.trim()) errors.label = "field.errors.label";
  if (hasOptions(field.type)) {
    const labels = field.options.map(({ label }) => label.trim().toLowerCase());
    if (labels.length === 0) errors.options = "field.errors.noOptions";
    else if (labels.includes("")) errors.options = "field.errors.blankOption";
    else if (new Set(labels).size < labels.length)
      errors.options = "field.errors.sameOption";
  }
  if (!isValidValue(field.type, field.defaultValue))
    errors.value = "errors.invalid";
  return errors;
}

/** What stops a template from being saved; its fields were checked when they
 *  joined it. */
export function templateErrorsOf(draft: TemplateDraft): TemplateErrors {
  return {
    ...(draft.name.trim() ? {} : { name: "editor.errors.name" }),
    ...(draft.fields.length > 0 ? {} : { fields: "editor.errors.fields" }),
  };
}

export const hasErrors = (errors: FieldErrors | TemplateErrors): boolean =>
  Object.keys(errors).length > 0;

/** The field as the records will show it. */
export const fieldOfDraft = (field: FieldDraft): CustomField => ({
  id: field.key,
  label: field.label,
  type: field.type,
  options: field.options.map((option) => ({ ...option, isArchived: false })),
  isRequired: field.isRequired,
  defaultValue: field.defaultValue,
});

export const toTemplateInput = (draft: TemplateDraft): CreateTemplateInput => ({
  name: draft.name.trim(),
  description: draft.description.trim() || null,
  appliesToContacts: draft.appliesToContacts,
  appliesToDeals: draft.appliesToDeals,
  fields: draft.fields.map((field) => ({
    ...(field.id ? { id: field.id } : {}),
    label: field.label.trim(),
    type: field.type,
    options: field.options.map(({ id, label }) => ({
      id,
      label: label.trim(),
    })),
    isRequired: field.isRequired,
    defaultValue: isBlank(field.defaultValue) ? null : field.defaultValue,
  })),
});

/** Whether saving one would change the other. */
export const isSameTemplate = (a: TemplateDraft, b: TemplateDraft): boolean =>
  JSON.stringify(toTemplateInput(a)) === JSON.stringify(toTemplateInput(b));

/** Something a save changes in what the records show. */
export interface TemplateChange {
  kind:
    | "info"
    | "added"
    | "removed"
    | "retyped"
    | "renamed"
    | "options"
    | "required"
    | "optional"
    | "order";
  /** Of the field, but for `info` and `order`. */
  name: string;
  /** What a renamed one was called. */
  from?: string;
  /** Records that answered a removed one. */
  answerCount?: number;
}

/** What a save makes a new version of, in words. A default value or what gets
 *  the template by itself changes no record, so neither is here. */
export function templateChangesOf(
  base: TemplateDraft,
  draft: TemplateDraft,
): TemplateChange[] {
  const before = new Map(
    base.fields.flatMap((field) => (field.id ? [[field.id, field]] : [])),
  );
  const changes: TemplateChange[] = [];
  const [was, is] = [toTemplateInput(base), toTemplateInput(draft)];
  if (was.name !== is.name || was.description !== is.description)
    changes.push({ kind: "info", name: is.name });
  const optionsOf = ({ options }: FieldDraft) =>
    JSON.stringify(options.map(({ id, label }) => [id, label.trim()]));
  for (const field of draft.fields) {
    const name = field.label.trim();
    const old = field.id ? before.get(field.id) : undefined;
    if (!old) changes.push({ kind: "added", name });
    else if (old.type !== field.type) changes.push({ kind: "retyped", name });
    else {
      if (old.label !== name)
        changes.push({ kind: "renamed", name, from: old.label });
      if (optionsOf(old) !== optionsOf(field))
        changes.push({ kind: "options", name });
      if (old.isRequired !== field.isRequired)
        changes.push({
          kind: field.isRequired ? "required" : "optional",
          name,
        });
    }
  }
  const kept = draft.fields.flatMap(({ id }) => (id ? [id] : []));
  for (const field of base.fields)
    if (field.id && !kept.includes(field.id))
      changes.push({
        kind: "removed",
        name: field.label,
        answerCount: field.answerCount,
      });
  const order = base.fields.flatMap(({ id }) =>
    id && kept.includes(id) ? [id] : [],
  );
  if (order.some((id, index) => id !== kept[index]))
    changes.push({ kind: "order", name: "" });
  return changes;
}
