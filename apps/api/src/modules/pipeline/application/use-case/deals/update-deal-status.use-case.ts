import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import type { UpdateDealStatusDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import { lostReasonLabel } from "@modules/pipeline/application/service/lost-reason-label";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { ILostReasonsRepository } from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface UpdateDealStatusInput extends UpdateDealStatusDTO {
  accountId: string;
  id: string;
}

/** Won, lost (keeping the label of the account's reason picked) or open
 *  again: see `Deal.statusTarget`. */
@injectable()
export class UpdateDealStatusUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.LostReasonsRepository)
    private readonly reasons: ILostReasonsRepository,
  ) {}

  async execute({
    accountId,
    id,
    status,
    lostReasonId,
  }: UpdateDealStatusInput): Promise<DealCardDTO> {
    const lostReason = await lostReasonLabel(
      this.reasons,
      accountId,
      status,
      lostReasonId,
    );
    const deal = await this.deals.changeStatus(
      accountId,
      id,
      { status, lostReason },
      new Date(),
    );
    const card = deal ? await this.deals.findCard(accountId, id) : null;
    if (!card) throw dealNotFound();
    return dealCardDTO(card);
  }
}
