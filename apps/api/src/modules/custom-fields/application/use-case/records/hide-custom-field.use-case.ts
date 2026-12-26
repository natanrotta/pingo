import { inject, injectable } from "tsyringe";
import type { RecordCustomFieldsDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import {
  readRecordFields,
  recordCustomFieldsDTO,
} from "@modules/custom-fields/application/service/record-fields";
import type {
  IRecordCustomFieldsRepository,
  RecordRef,
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import { recordNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";

/** Takes one field out of one record. */
@injectable()
export class HideCustomFieldUseCase {
  constructor(
    @inject(DI_TOKENS.RecordCustomFieldsRepository)
    private readonly records: IRecordCustomFieldsRepository,
  ) {}

  async execute(
    record: RecordRef,
    templateId: string,
    fieldId: string,
    origin: ChangeOrigin,
  ): Promise<RecordCustomFieldsDTO> {
    if (!(await this.records.hideField(record, templateId, fieldId, origin)))
      throw recordNotFound(record.kind);
    return recordCustomFieldsDTO(await readRecordFields(this.records, record));
  }
}
