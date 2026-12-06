import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { PipelineBoardDTO } from "@pingo/shared-types";
import type { DealFilterDTO } from "@modules/pipeline/application/dto/deal.dto";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import { pipelineNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface GetPipelineBoardInput {
  accountId: string;
  id: string;
  filter: DealFilterDTO;
}

/** How many deals match the filter in each stage (every stage, in board
 *  order) and per status: the board's header and column counts. */
@injectable()
export class GetPipelineBoardUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute({
    accountId,
    id,
    filter,
  }: GetPipelineBoardInput): Promise<PipelineBoardDTO> {
    const stages = await this.stages.listByPipeline(accountId, id);
    if (stages.length === 0) throw pipelineNotFound();
    const counts = await this.deals.board(accountId, id, filter);
    return {
      stages: stages.map((stage) => ({
        stageId: stage.id,
        count: counts.byStage.get(stage.id) ?? 0,
      })),
      total: counts.open + counts.won + counts.lost,
      open: counts.open,
      won: counts.won,
      lost: counts.lost,
    };
  }
}
