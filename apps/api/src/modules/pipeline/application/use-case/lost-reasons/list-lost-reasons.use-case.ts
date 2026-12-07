import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { LostReasonPageDTO } from "@pingo/shared-types";
import type { ILostReasonsRepository } from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";
import type { PickerPageQuery } from "@shared/dto/common.dto";
import {
  decodeLabelCursor,
  encodeLabelCursor,
} from "@shared/util/label-cursor";

export interface ListLostReasonsInput extends PickerPageQuery {
  accountId: string;
}

/** A page of the account's lost reasons by label (A→Z), for the picker. */
@injectable()
export class ListLostReasonsUseCase {
  constructor(
    @inject(DI_TOKENS.LostReasonsRepository)
    private readonly reasons: ILostReasonsRepository,
  ) {}

  async execute({
    accountId,
    search,
    cursor,
    limit,
  }: ListLostReasonsInput): Promise<LostReasonPageDTO> {
    const page = await this.reasons.list(accountId, {
      search,
      after: cursor ? decodeLabelCursor(cursor) : undefined,
      limit,
    });
    return {
      reasons: page.reasons.map((reason) => reason.toJSON()),
      nextCursor: page.next ? encodeLabelCursor(page.next) : null,
    };
  }
}
