import type { NewRecordCustomFieldsDTO } from "@modules/custom-fields/application/dto/custom-field.dto";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import { planAnswers } from "@modules/custom-fields/domain/value-object/custom-answers";
import {
  customFieldRequired,
  customTemplateArchived,
  customTemplateNotFound,
} from "@modules/custom-fields/domain/value-object/custom-field-errors";
import type { NewRecordFields } from "@modules/custom-fields/domain/value-object/custom-field-value";

/** Every template must be the account's, every answer must fit its field, and
 *  every required field must have one. */
export async function readNewRecordFields(
  templates: ICustomFieldTemplatesRepository,
  accountId: string,
  { templateIds, values }: NewRecordCustomFieldsDTO,
): Promise<NewRecordFields> {
  const found = await templates.findByIds(accountId, templateIds);
  if (found.length !== templateIds.length) throw customTemplateNotFound();
  if (found.some((template) => template.isArchived))
    throw customTemplateArchived();
  const fields = found.flatMap((template) => template.fields);
  const writes = planAnswers(fields, values);
  const answered = new Set(
    writes.filter(({ value }) => value !== null).map((write) => write.fieldId),
  );
  const missing = fields.filter(
    (field) => field.isRequired && !answered.has(field.id),
  );
  if (missing.length > 0)
    throw customFieldRequired(missing.map(({ label }) => label));
  return { templateIds, values: writes };
}
