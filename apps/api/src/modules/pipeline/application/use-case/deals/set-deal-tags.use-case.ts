import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import { assertAccountTags } from "@modules/contacts/application/service/contact-input";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import type { SetDealTagsDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import { dealTagsEvents } from "@modules/pipeline/application/service/deal-events";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface SetDealTagsInput extends SetDealTagsDTO {
  accountId: string;
  id: string;
  origin: ChangeOrigin;
}

/** The deal's own tags, all of them; the contact's stay as they are. */
@injectable()
export class SetDealTagsUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.TagsRepository)
    private readonly tags: ITagsRepository,
    @inject(DI_TOKENS.DealHistory)
    private readonly history: IDealHistory,
  ) {}

  async execute({
    accountId,
    id,
    origin,
    tagIds,
  }: SetDealTagsInput): Promise<DealCardDTO> {
    await assertAccountTags(this.tags, accountId, tagIds);
    return this.history.atomic(async () => {
      const change = await this.deals.setTags(accountId, id, tagIds);
      if (!change) throw dealNotFound();
      await this.history.record(dealTagsEvents(accountId, change, origin));
      const card = await this.deals.findCard(accountId, id);
      if (!card) throw dealNotFound();
      return dealCardDTO(card);
    });
  }
}
