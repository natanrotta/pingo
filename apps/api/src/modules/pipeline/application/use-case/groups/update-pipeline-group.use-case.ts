import { inject, injectable } from "tsyringe";
import type { PipelineGroupDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { UpdatePipelineGroupDTO } from "@modules/pipeline/application/dto/pipeline-group.dto";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import { pipelineGroupNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface UpdatePipelineGroupInput extends UpdatePipelineGroupDTO {
  accountId: string;
  id: string;
}

/** The default group too: it may be renamed, only never deleted. */
@injectable()
export class UpdatePipelineGroupUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineGroupsRepository)
    private readonly groups: IPipelineGroupsRepository,
  ) {}

  async execute({
    accountId,
    id,
    ...changes
  }: UpdatePipelineGroupInput): Promise<PipelineGroupDTO> {
    const group = await this.groups.update(accountId, id, changes);
    if (!group) throw pipelineGroupNotFound();
    return group.toJSON();
  }
}
