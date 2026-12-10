import { inject, injectable } from "tsyringe";
import type { ContactDealDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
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
export type ContactDeal = ContactDealDTO;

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
    @inject(DI_TOKENS.PipelineGroupsRepository)
    private readonly groups: IPipelineGroupsRepository,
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
          const group = pipeline
            ? await this.groups.findById(accountId, pipeline.groupId)
            : null;
          return [pipelineId, { pipeline, stages, group }] as const;
        }),
      ),
    );
    return deals.map((deal) => {
      const place = places.get(deal.pipelineId);
      const stage = place?.stages.find((one) => one.id === deal.stageId);
      const json = deal.toJSON();
      return {
        id: deal.id,
        groupName: place?.group?.name ?? "",
        pipelineId: deal.pipelineId,
        pipelineName: place?.pipeline?.name ?? "",
        stageId: deal.stageId,
        stageName: stage?.name ?? "",
        stageColor: stage?.color ?? "gray",
        status: deal.status,
        stageEnteredAt: json.stageEnteredAt,
        assignee: deal.assignee,
        createdAt: json.createdAt,
      };
    });
  }
}
