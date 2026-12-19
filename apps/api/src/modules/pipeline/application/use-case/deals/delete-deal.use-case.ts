import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/ai-actions/domain/value-object/actor";
import type { CrmEventRecorder } from "@modules/pipeline/application/service/crm-event-recorder";
import {
  dealRemovedEvent,
  stageNameOf,
} from "@modules/pipeline/application/service/deal-events";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { dealNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface DeleteDealInput {
  accountId: string;
  id: string;
  origin: ChangeOrigin;
}

/** Out of the origin for good; the contact stays. Its history ends with
 *  `removed`, naming where it was. */
@injectable()
export class DeleteDealUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.CrmEventRecorder)
    private readonly history: CrmEventRecorder,
  ) {}

  async execute({ accountId, id, origin }: DeleteDealInput): Promise<void> {
    const deal = await this.deals.findById(accountId, id);
    if (!deal) throw dealNotFound();
    const [pipeline, stages] = await Promise.all([
      this.pipelines.findById(accountId, deal.pipelineId),
      this.stages.listByPipeline(accountId, deal.pipelineId),
    ]);
    return this.history.atomic(async () => {
      if (!(await this.deals.delete(accountId, id))) throw dealNotFound();
      await this.history.record(
        dealRemovedEvent(
          accountId,
          deal,
          {
            pipelineName: pipeline?.name ?? "",
            stageName: stageNameOf(stages, deal.stageId),
          },
          origin,
          new Date(),
        ),
      );
    });
  }
}
