import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

/** A deal for the drawer. */
@injectable()
export class GetDealUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<DealCardDTO> {
    const card = await this.deals.findCard(accountId, id);
    if (!card) throw dealNotFound();
    return dealCardDTO(card);
  }
}
