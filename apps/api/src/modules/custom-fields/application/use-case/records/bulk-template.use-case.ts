import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type {
  IRecordCustomFieldsRepository,
  RecordRef,
} from "@modules/custom-fields/domain/repository/record-custom-fields-repository.interface";
import { recordNotFound } from "@modules/custom-fields/domain/value-object/custom-field-errors";
import { runBulk } from "@shared/util/bulk";

@injectable()
export class BulkTemplateUseCase {
  constructor(
    @inject(DI_TOKENS.RecordCustomFieldsRepository)
    private readonly records: IRecordCustomFieldsRepository,
  ) {}

  execute({
    accountId,
    kind,
    ids,
    templateId,
    action,
    beforeEach,
  }: Omit<RecordRef, "id"> & {
    ids: string[];
    templateId: string;
    action: "link" | "unlink";
    beforeEach?: (id: string) => Promise<void>;
  }) {
    return runBulk(ids, async (id) => {
      await beforeEach?.(id);
      if (!(await this.records[action]({ accountId, kind, id }, templateId)))
        throw recordNotFound(kind);
    });
  }
}
