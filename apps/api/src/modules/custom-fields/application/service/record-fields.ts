import type { RecordCustomFieldsDTO } from "@pingo/shared-types";
import type {
  IRecordCustomFieldsRepository,
  RecordCustomFields,
  RecordRef,
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import { recordNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";

/** A field that is not in the version of the record only shows where it was
 *  answered. */
export const recordCustomFieldsDTO = ({
  templates,
  values,
}: RecordCustomFields): RecordCustomFieldsDTO => ({
  templates: templates.map(({ fields, ...template }) => ({
    ...template,
    fields: fields
      .filter((field) => !field.isArchived || values.has(field.id))
      .map((field) => ({ ...field, value: values.get(field.id) ?? null })),
  })),
});

export async function readRecordFields(
  records: IRecordCustomFieldsRepository,
  record: RecordRef,
): Promise<RecordCustomFields> {
  const found = await records.find(record);
  if (!found) throw recordNotFound(record.kind);
  return found;
}
