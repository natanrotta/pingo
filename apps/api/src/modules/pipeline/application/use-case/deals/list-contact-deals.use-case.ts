import { inject, injectable } from "tsyringe";
import type { AssigneeDTO, DealStatus } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";

export const CONTACT_DEALS_DEFAULT_LIMIT = 20;
export const CONTACT_DEALS_MAX_LIMIT = 50;

export interface ListContactDealsInput {
  accountId: string;
  contactId: string;
  limit?: number;
}

/** A deal of a contact, with the names of where it is. */
export interface ContactDeal {
  id: string;
  pipelineId: string;
  pipelineName: string;
  stageId: string;
  stageName: string;
  status: DealStatus;
  assignee: AssigneeDTO | null;
  createdAt: string;
}

/** The deals a contact has in every pipeline of the account, the newest
 *  first. A contact that is nobody's has none. */
@injectable()
export class ListContactDealsUseCase {
  constructor(
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
  ) {}

  async execute({
    accountId,
    contactId,
    limit = CONTACT_DEALS_DEFAULT_LIMIT,
  }: ListContactDealsInput): Promise<ContactDeal[]> {
    const deals = await this.deals.listByContact(
      accountId,
      contactId,
      Math.min(Math.max(limit, 1), CONTACT_DEALS_MAX_LIMIT),
    );
    const pipelineIds = [...new Set(deals.map((deal) => deal.pipelineId))];
    const places = new Map(
      await Promise.all(
        pipelineIds.map(async (pipelineId) => {
          const [pipeline, stages] = await Promise.all([
            this.pipelines.findById(accountId, pipelineId),
            this.stages.listByPipeline(accountId, pipelineId),
          ]);
          return [pipelineId, { pipeline, stages }] as const;
        }),
      ),
    );
    return deals.map((deal) => {
      const place = places.get(deal.pipelineId);
      return {
        id: deal.id,
        pipelineId: deal.pipelineId,
        pipelineName: place?.pipeline?.name ?? "",
        stageId: deal.stageId,
        stageName:
          place?.stages.find((stage) => stage.id === deal.stageId)?.name ?? "",
        status: deal.status,
        assignee: deal.assignee,
        createdAt: deal.toJSON().createdAt,
      };
    });
  }
}
