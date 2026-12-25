import { inject, injectable } from "tsyringe";
import type { PipelineDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { SavePipelineStagesDTO } from "@modules/pipeline/application/dto/pipeline-stages.dto";
import { pipelineDetail } from "@modules/pipeline/application/service/pipeline-detail";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface SavePipelineStagesInput extends SavePipelineStagesDTO {
  accountId: string;
  id: string;
  origin: ChangeOrigin;
}

/** Creates, renames, recolors, reorders and deletes the stages between Base
 *  and Concluído in one go; a deleted stage's deals go to Base,
 *  each with its event. */
@injectable()
export class SavePipelineStagesUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineGroupsRepository)
    private readonly groups: IPipelineGroupsRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
  ) {}

  async execute({
    accountId,
    id,
    origin,
    stages,
  }: SavePipelineStagesInput): Promise<PipelineDetailDTO> {
    const saved = await this.stages.save(accountId, id, stages, origin);
    if (!saved) throw pipelineNotFound();
    const pipeline = await this.pipelines.findById(accountId, id);
    const group = pipeline
      ? await this.groups.findById(accountId, pipeline.groupId)
      : null;
    // Deleted right after the save: gone for the caller too.
    if (!pipeline || !group) throw pipelineNotFound();
    const dealCounts = await this.stages.countDeals(accountId, id);
    return pipelineDetail(pipeline, group, saved, dealCounts);
  }
}
