import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { DealPageDTO } from "@pingo/shared-types";
import type { ListDealsDTO } from "@modules/pipeline/application/dto/deal.dto";
import { dealCardDTO } from "@modules/pipeline/application/service/deal-card";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import {
  decodeDealCursor,
  encodeDealCursor,
} from "@modules/pipeline/domain/value-object/deal-cursor";
import {
  pipelineNotFound,
  pipelineStageNotFound,
} from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface ListDealsInput extends ListDealsDTO {
  accountId: string;
  pipelineId: string;
}

/** One page of one column, with the board's filter and order. */
@injectable()
export class ListDealsUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute({
    accountId,
    pipelineId,
    stageId,
    sort,
    cursor,
    limit,
    ...filter
  }: ListDealsInput): Promise<DealPageDTO> {
    const after = cursor ? decodeDealCursor(cursor, sort) : undefined;
    const stages = await this.stages.listByPipeline(accountId, pipelineId);
    if (stages.length === 0) throw pipelineNotFound();
    if (!stages.some((stage) => stage.id === stageId)) {
      throw pipelineStageNotFound();
    }
    const page = await this.deals.listColumn(accountId, {
      pipelineId,
      stageId,
      filter: { ...filter, search: filter.search || undefined },
      sort,
      after,
      limit,
    });
    return {
      deals: page.cards.map(dealCardDTO),
      nextCursor: page.next ? encodeDealCursor(page.next) : null,
    };
  }
}
