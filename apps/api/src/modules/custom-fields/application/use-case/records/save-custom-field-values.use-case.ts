import { inject, injectable } from "tsyringe";
import type { RecordCustomFieldsDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { SaveCustomFieldValuesDTO } from "@modules/custom-fields/application/dto/custom-field.dto";
import {
  readRecordFields,
  recordCustomFieldsDTO,
} from "@modules/custom-fields/application/service/record-fields";
import type {
  IRecordCustomFieldsRepository,
  RecordRef,
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import { planAnswers } from "@modules/custom-fields/domain/value-object/custom-answers";
import { recordNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";

/** Answers of a record that exists. A required field may be left blank here:
 *  the dashboard only warns. */
@injectable()
export class SaveCustomFieldValuesUseCase {
  constructor(
    @inject(DI_TOKENS.RecordCustomFieldsRepository)
    private readonly records: IRecordCustomFieldsRepository,
  ) {}

  async execute(
    record: RecordRef,
    { values }: SaveCustomFieldValuesDTO,
    origin: ChangeOrigin,
  ): Promise<RecordCustomFieldsDTO> {
    const current = await readRecordFields(this.records, record);
    const writes = planAnswers(
      current.templates.flatMap((template) => template.fields),
      values,
      current.values,
    );
    if (!(await this.records.saveValues(record, writes, origin)))
      throw recordNotFound(record.kind);
    return recordCustomFieldsDTO(await readRecordFields(this.records, record));
  }
}
