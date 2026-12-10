import { inject, injectable } from "tsyringe";
import type {
  AssigneeFilter,
  DealPageDTO,
  DealSort,
  DealStatus,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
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

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SearchDealsInput {
  accountId: string;
  pipelineId: string;
  /** Absent: every stage of the pipeline. */
  stageId?: string;
  contactId?: string;
  /** In their stage for at least this many days. */
  stoppedDays?: number;
  search?: string;
  tagIds?: string[];
  statuses?: DealStatus[];
  assignee?: AssigneeFilter;
  sort: DealSort;
  cursor?: string;
  limit: number;
}

/**
 * One page of the deals of a pipeline, of one stage or of all of them, with
 * the board's filter plus two the board has no use for: one contact's deals
 * and the ones that stopped. The board itself reads a column at a time
 * (`ListDealsUseCase`).
 */
@injectable()
export class SearchDealsUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
  ) {}

  async execute(
    {
      accountId,
      pipelineId,
      stageId,
      stoppedDays,
      sort,
      cursor,
      limit,
      search,
      ...filter
    }: SearchDealsInput,
    now: Date = new Date(),
  ): Promise<DealPageDTO> {
    const after = cursor ? decodeDealCursor(cursor, sort) : undefined;
    const stages = await this.stages.listByPipeline(accountId, pipelineId);
    if (stages.length === 0) throw pipelineNotFound();
    if (stageId && !stages.some((stage) => stage.id === stageId)) {
      throw pipelineStageNotFound();
    }
    const page = await this.deals.listColumn(accountId, {
      pipelineId,
      stageId,
      filter: {
        ...filter,
        search: search?.trim() || undefined,
        enteredBefore:
          stoppedDays === undefined
            ? undefined
            : new Date(now.getTime() - stoppedDays * DAY_MS),
      },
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
