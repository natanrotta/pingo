import type {
  CustomFieldOptionDTO,
  CustomFieldType,
  CustomFieldValue,
} from "@pingo/shared-types";
import type { CustomField } from "../entity/custom-field-template.entity";
import {
  customFieldNotFound,
  customFieldValueInvalid,
} from "./custom-field-errors";
import { fitCustomFieldValue, hasOptions } from "./custom-field-value";

/** A field as the user saved it. */
export interface FieldDraft {
  id?: string | undefined;
  label: string;
  type: CustomFieldType;
  options: { id: string; label: string }[];
  isRequired: boolean;
  defaultValue: CustomFieldValue | null;
}

/** A field as it is written; `id` is absent on a new one. */
export interface PlannedField {
  id?: string;
  label: string;
  type: CustomFieldType;
  options: CustomFieldOptionDTO[];
  isRequired: boolean;
  defaultValue: CustomFieldValue | null;
}

export interface FieldsPlan {
  /** In order. */
  fields: PlannedField[];
}

/** An option the field had and the draft leaves out is archived, for the
 *  records that picked it. */
function mergeOptions(
  draft: FieldDraft,
  previous: CustomField | undefined,
): CustomFieldOptionDTO[] {
  if (!hasOptions(draft.type)) return [];
  const live = draft.options.map(({ id, label }) => ({
    id,
    label,
    isArchived: false,
  }));
  const sent = new Set(live.map(({ id }) => id));
  const gone = (previous?.options ?? [])
    .filter(({ id }) => !sent.has(id))
    .map((option) => ({ ...option, isArchived: true }));
  return [...live, ...gone];
}

/** What a save of the whole template writes. Only fields the template has now
 *  may be named by id. One of another type is a new field: the answers given
 *  stay true to the one they were given to. */
export function planFields(
  previous: CustomField[],
  drafts: FieldDraft[],
): FieldsPlan {
  const live = new Map(
    previous.filter((field) => !field.isDeleted).map((f) => [f.id, f]),
  );
  const invalid: string[] = [];
  const fields = drafts.map((draft): PlannedField => {
    const named = draft.id === undefined ? undefined : live.get(draft.id);
    if (draft.id !== undefined && !named) throw customFieldNotFound();
    const before = named?.type === draft.type ? named : undefined;
    const options = mergeOptions(draft, before);
    const defaultValue = fitCustomFieldValue(
      { type: draft.type, options },
      draft.defaultValue,
    );
    if (defaultValue === undefined) invalid.push(draft.label);
    return {
      ...(before && { id: before.id }),
      label: draft.label,
      type: draft.type,
      options,
      isRequired: draft.isRequired,
      defaultValue: defaultValue ?? null,
    };
  });
  if (invalid.length > 0) throw customFieldValueInvalid(invalid);
  return { fields };
}
