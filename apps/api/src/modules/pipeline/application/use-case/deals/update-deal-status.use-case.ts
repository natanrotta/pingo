import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { UpdateDealStatusDTO } from "@modules/pipeline/application/dto/deal.dto";
import type { IDealHistory } from "@modules/pipeline/domain/provider/deal-history.interface";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import { dealChangeEvent } from "@modules/pipeline/application/service/deal-events";
import { lostReasonLabel } from "@modules/pipeline/application/service/lost-reason-label";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { ILostReasonsRepository } from "@modules/pipeline/domain/repository/lost-reasons-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface UpdateDealStatusInput extends UpdateDealStatusDTO {
  accountId: string;
  id: string;
  origin: ChangeOrigin;
}

/** Won, lost (keeping the label of the account's reason picked) or open
 *  again: see `Deal.statusTarget`. The history gets `won`, `lost` or
 *  `reopened` when the status changed. */
@injectable()
export class UpdateDealStatusUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.LostReasonsRepository)
    private readonly reasons: ILostReasonsRepository,
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.DealHistory)
    private readonly history: IDealHistory,
  ) {}

  async execute({
    accountId,
    id,
    origin,
    status,
    lostReasonId,
  }: UpdateDealStatusInput): Promise<DealCardDTO> {
    const lostReason = await lostReasonLabel(
      this.reasons,
      accountId,
      status,
      lostReasonId,
    );
    const now = new Date();
    return this.history.atomic(async () => {
      const change = await this.deals.changeStatus(
        accountId,
        id,
        { status, lostReason },
        now,
      );
      if (!change) throw dealNotFound();
      const event = dealChangeEvent(
        accountId,
        change.before,
        change.after,
        await this.stages.listByPipeline(accountId, change.after.pipelineId),
        origin,
        now,
      );
      if (event) await this.history.record(event);
      const card = await this.deals.findCard(accountId, id);
      if (!card) throw dealNotFound();
      return dealCardDTO(card);
    });
  }
}
