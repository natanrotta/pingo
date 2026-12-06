import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import type { UpdateDealDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface UpdateDealInput extends UpdateDealDTO {
  accountId: string;
  id: string;
}

/** The deal's own fields (value, description): those sent change, null
 *  clears one, the rest stay. */
@injectable()
export class UpdateDealUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute({
    accountId,
    id,
    valueCents,
    description,
  }: UpdateDealInput): Promise<DealCardDTO> {
    const saved = await this.deals.update(accountId, id, {
      valueCents,
      description,
    });
    const card = saved ? await this.deals.findCard(accountId, id) : null;
    if (!card) throw dealNotFound();
    return dealCardDTO(card);
  }
}
