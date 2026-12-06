import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import type { MoveDealDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface MoveDealInput extends MoveDealDTO {
  accountId: string;
  id: string;
}

/** A card dropped somewhere on the board: see `IDealsRepository.move`. */
@injectable()
export class MoveDealUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute({
    accountId,
    id,
    ...place
  }: MoveDealInput): Promise<DealCardDTO> {
    const deal = await this.deals.move(accountId, id, place, new Date());
    const card = deal ? await this.deals.findCard(accountId, id) : null;
    if (!card) throw dealNotFound();
    return dealCardDTO(card);
  }
}
