import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import { assertAccountTags } from "@modules/contacts/application/service/contact-input";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import type { SetDealTagsDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface SetDealTagsInput extends SetDealTagsDTO {
  accountId: string;
  id: string;
}

/** The deal's own tags, all of them; the contact's stay as they are. */
@injectable()
export class SetDealTagsUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.TagsRepository)
    private readonly tags: ITagsRepository,
  ) {}

  async execute({
    accountId,
    id,
    tagIds,
  }: SetDealTagsInput): Promise<DealCardDTO> {
    await assertAccountTags(this.tags, accountId, tagIds);
    const saved = await this.deals.setTags(accountId, id, tagIds);
    const card = saved ? await this.deals.findCard(accountId, id) : null;
    if (!card) throw dealNotFound();
    return dealCardDTO(card);
  }
}
