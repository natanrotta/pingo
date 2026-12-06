import { inject, injectable } from "tsyringe";
import type { TagPageDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import { tagWithCountToJSON } from "@modules/contacts/domain/entity/tag.entity";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import type { PickerPageQuery } from "@shared/dto/common.dto";
import {
  decodeLabelCursor,
  encodeLabelCursor,
} from "@shared/util/label-cursor";

export interface ListTagPageInput extends PickerPageQuery {
  accountId: string;
}

/** A page of the account's tags by label (A→Z), each with how many live
 *  contacts have it: for a picker. */
@injectable()
export class ListTagPageUseCase {
  constructor(
    @inject(DI_TOKENS.TagsRepository)
    private readonly tags: ITagsRepository,
  ) {}

  async execute({
    accountId,
    search,
    cursor,
    limit,
  }: ListTagPageInput): Promise<TagPageDTO> {
    const page = await this.tags.page(accountId, {
      search,
      after: cursor ? decodeLabelCursor(cursor) : undefined,
      limit,
    });
    return {
      tags: page.tags.map(tagWithCountToJSON),
      nextCursor: page.next ? encodeLabelCursor(page.next) : null,
    };
  }
}
