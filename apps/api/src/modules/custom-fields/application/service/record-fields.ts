import type { RecordCustomFieldsDTO } from "@pingo/shared-types";
import type {
  IRecordCustomFieldsRepository,
  RecordCustomFields,
  RecordRef,
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import { recordNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";

/** A deleted field only shows where it was answered. */
export const recordCustomFieldsDTO = ({
  templates,
  values,
}: RecordCustomFields): RecordCustomFieldsDTO => ({
  templates: templates.map(({ id, name, description, allFields }) => ({
    id,
    name,
    description,
    fields: allFields
      .filter((field) => !field.isDeleted || values.has(field.id))
      .map(({ isDeleted, ...field }) => ({
        ...field,
        value: values.get(field.id) ?? null,
        isArchived: isDeleted,
      })),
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
