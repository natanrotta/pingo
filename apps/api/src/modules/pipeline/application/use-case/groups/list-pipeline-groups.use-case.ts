import { inject, injectable } from "tsyringe";
import type { PipelineGroupWithPipelinesDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";

/** The selector: every group, the default first (made on the first visit),
 *  each with its pipelines and their counts. */
@injectable()
export class ListPipelineGroupsUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineGroupsRepository)
    private readonly groups: IPipelineGroupsRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
  ) {}

  async execute(accountId: string): Promise<PipelineGroupWithPipelinesDTO[]> {
    await this.groups.ensureDefault(accountId);
    const [groups, summaries] = await Promise.all([
      this.groups.list(accountId),
      this.pipelines.listSummaries(accountId),
    ]);
    return groups.map((group) => ({
      ...group.toJSON(),
      pipelines: summaries
        .filter(({ pipeline }) => pipeline.groupId === group.id)
        .map(({ pipeline, dealCount, stageCount }) => ({
          ...pipeline.toJSON(),
          dealCount,
          stageCount,
        })),
    }));
  }
}
