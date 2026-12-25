import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { UpdateDealDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import { dealUpdatedEvent } from "@modules/pipeline/application/service/deal-events";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface UpdateDealInput extends UpdateDealDTO {
  accountId: string;
  id: string;
  origin: ChangeOrigin;
}

/** Set or clear a deal's value. */
@injectable()
export class UpdateDealUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.DealHistory)
    private readonly history: IDealHistory,
  ) {}

  async execute({
    accountId,
    id,
    origin,
    valueCents,
  }: UpdateDealInput): Promise<DealCardDTO> {
    return this.history.atomic(async () => {
      const saved = await this.deals.update(accountId, id, { valueCents });
      if (!saved) throw dealNotFound();
      await this.history.record(
        dealUpdatedEvent(accountId, saved.deal, saved.valueBefore, origin),
      );
      const card = await this.deals.findCard(accountId, id);
      if (!card) throw dealNotFound();
      return dealCardDTO(card);
    });
  }
}
