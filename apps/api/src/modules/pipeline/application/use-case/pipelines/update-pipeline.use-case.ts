import { inject, injectable } from "tsyringe";
import type { PipelineDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { UpdatePipelineDTO } from "@modules/pipeline/application/dto/pipeline.dto";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import {
  pipelineGroupNotFound,
  pipelineNotFound,
} from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface UpdatePipelineInput extends UpdatePipelineDTO {
  accountId: string;
  id: string;
}

/** A new name, another group of the account (after its last origin), or
 *  both. */
@injectable()
export class UpdatePipelineUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineGroupsRepository)
    private readonly groups: IPipelineGroupsRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
  ) {}

  async execute({
    accountId,
    id,
    ...changes
  }: UpdatePipelineInput): Promise<PipelineDTO> {
    if (
      changes.groupId !== undefined &&
      !(await this.groups.findById(accountId, changes.groupId))
    ) {
      throw pipelineGroupNotFound();
    }
    const pipeline = await this.pipelines.update(accountId, id, changes);
    if (!pipeline) throw pipelineNotFound();
    return pipeline.toJSON();
  }
}
