import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealCardDTO } from "@pingo/shared-types";
import type { ChangeOrigin } from "@modules/ai-actions/domain/value-object/actor";
import type { MoveDealDTO } from "@modules/pipeline/application/dto/deal.dto";
import type { CrmEventRecorder } from "@modules/pipeline/application/service/crm-event-recorder";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import { dealChangeEvent } from "@modules/pipeline/application/service/deal-events";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface MoveDealInput extends MoveDealDTO {
  accountId: string;
  id: string;
  origin: ChangeOrigin;
}

/** A card dropped somewhere on the board: see `IDealsRepository.move`. The
 *  history gets `stage_moved` when the stage changed, or `reopened` for a
 *  closed deal dragged out of Concluído; a new order in the same stage is no
 *  event. */
@injectable()
export class MoveDealUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.CrmEventRecorder)
    private readonly history: CrmEventRecorder,
  ) {}

  async execute({
    accountId,
    id,
    origin,
    ...place
  }: MoveDealInput): Promise<DealCardDTO> {
    const before = await this.deals.findById(accountId, id);
    if (!before) throw dealNotFound();
    const stages = await this.stages.listByPipeline(
      accountId,
      before.pipelineId,
    );
    const now = new Date();
    return this.history.atomic(async () => {
      const deal = await this.deals.move(accountId, id, place, now);
      if (!deal) throw dealNotFound();
      const event = dealChangeEvent(
        accountId,
        before,
        deal,
        stages,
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
