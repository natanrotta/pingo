import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import type { UpdateDealStatusDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface UpdateDealStatusInput extends UpdateDealStatusDTO {
  accountId: string;
  id: string;
}

/** Won, lost (with a reason) or open again: see `Deal.statusTarget`. */
@injectable()
export class UpdateDealStatusUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute({
    accountId,
    id,
    status,
    lostReason,
  }: UpdateDealStatusInput): Promise<DealCardDTO> {
    const deal = await this.deals.changeStatus(
      accountId,
      id,
      { status, lostReason: lostReason ?? null },
      new Date(),
    );
    const card = deal ? await this.deals.findCard(accountId, id) : null;
    if (!card) throw dealNotFound();
    return dealCardDTO(card);
  }
}
