import { inject, injectable } from "tsyringe";
import type { PipelineDetailDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { CreatePipelineDTO } from "@modules/pipeline/application/dto/pipeline.dto";
import { pipelineDetail } from "@modules/pipeline/application/service/pipeline-detail";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineGroupNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface CreatePipelineInput extends CreatePipelineDTO {
  accountId: string;
}

/** An origin, born with Base and Concluído; with no group, in the default
 *  one. */
@injectable()
export class CreatePipelineUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineGroupsRepository)
    private readonly groups: IPipelineGroupsRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
  ) {}

  async execute({
    accountId,
    name,
    groupId,
  }: CreatePipelineInput): Promise<PipelineDetailDTO> {
    const group = groupId
      ? await this.groups.findById(accountId, groupId)
      : await this.groups.ensureDefault(accountId);
    if (!group) throw pipelineGroupNotFound();
    const { pipeline, stages } = await this.pipelines.create(accountId, {
      groupId: group.id,
      name,
    });
    return pipelineDetail(pipeline, group, stages);
  }
}
