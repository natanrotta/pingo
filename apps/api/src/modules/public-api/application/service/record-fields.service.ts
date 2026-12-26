import { container } from "tsyringe";
import type {
  CustomFieldValue,
  RecordCustomFieldsDTO,
} from "@pingo/shared-types";
import { GetRecordCustomFieldsUseCase } from "@modules/custom-fields/application/use-case/records";
import type { RecordRef } from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";

type RecordFieldDTO =
  RecordCustomFieldsDTO["templates"][number]["fields"][number];

/** An option by its label: an agent never needs its id. */
export const readableAnswer = (
  { options }: Pick<RecordFieldDTO, "options">,
  value: CustomFieldValue | null,
): CustomFieldValue | null => {
  const label = (id: string) =>
    options.find((option) => option.id === id)?.label ?? id;
  if (Array.isArray(value)) return value.map(label);
  return typeof value === "string" ? label(value) : value;
};

/** The custom fields of a contact or a deal as an agent reads them, and as it
 *  answers them (`contacts_set_fields`, `deals_set_fields`). */
export async function customFieldsOf(record: RecordRef) {
  const { templates } = await container
    .resolve(GetRecordCustomFieldsUseCase)
    .execute(record);
  return templates.flatMap((template) =>
    template.fields.map((field) => ({
      fieldId: field.id,
      template: template.name,
      label: field.label,
      type: field.type,
      ...(field.options.length > 0 && {
        options: field.options
          .filter(({ isArchived }) => !isArchived)
          .map(({ label }) => label),
      }),
      isRequired: field.isRequired,
      value: readableAnswer(field, field.value),
    })),
  );
}
