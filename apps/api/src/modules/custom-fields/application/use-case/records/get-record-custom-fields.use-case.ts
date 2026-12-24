import { inject, injectable } from "tsyringe";
import type { RecordCustomFieldsDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import {
  readRecordFields,
  recordCustomFieldsDTO,
} from "@modules/custom-fields/application/service/record-fields";
import type {
  IRecordCustomFieldsRepository,
  RecordRef,
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";

/** The templates of a contact or a deal, with its answers. */
@injectable()
export class GetRecordCustomFieldsUseCase {
  constructor(
    @inject(DI_TOKENS.RecordCustomFieldsRepository)
    private readonly records: IRecordCustomFieldsRepository,
  ) {}

  async execute(record: RecordRef): Promise<RecordCustomFieldsDTO> {
    return recordCustomFieldsDTO(await readRecordFields(this.records, record));
  }
}
