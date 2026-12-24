import type {
  CustomFieldValue,
  CustomFieldValuesDTO,
} from "@pingo/shared-types";
import type { CustomField } from "../entity/custom-field-template.entity";
import {
  customFieldNotFound,
  customFieldValueInvalid,
} from "./custom-field-errors";
import {
  type CustomValueWrite,
  fitCustomFieldValue,
} from "./custom-field-value";

/** The answers to write, each checked against its field. Every id must be of a
 *  field the record's templates have now. */
export function planAnswers(
  fields: CustomField[],
  values: CustomFieldValuesDTO,
  current: ReadonlyMap<string, CustomFieldValue> = new Map(),
): CustomValueWrite[] {
  const byId = new Map(
    fields.filter((field) => !field.isDeleted).map((f) => [f.id, f]),
  );
  const invalid: string[] = [];
  const writes: CustomValueWrite[] = [];
  for (const [fieldId, value] of Object.entries(values)) {
    const field = byId.get(fieldId);
    if (!field) throw customFieldNotFound();
    const fitted = fitCustomFieldValue(field, value, current.get(fieldId));
    if (fitted === undefined) invalid.push(field.label);
    else writes.push({ fieldId, type: field.type, value: fitted });
  }
  if (invalid.length > 0) throw customFieldValueInvalid(invalid);
  return writes;
}
