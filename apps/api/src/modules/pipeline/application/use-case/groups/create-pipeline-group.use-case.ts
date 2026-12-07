import { inject, injectable } from "tsyringe";
import type { PipelineGroupDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { CreatePipelineGroupDTO } from "@modules/pipeline/application/dto/pipeline-group.dto";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";

export interface CreatePipelineGroupInput extends CreatePipelineGroupDTO {
  accountId: string;
}

@injectable()
export class CreatePipelineGroupUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineGroupsRepository)
    private readonly groups: IPipelineGroupsRepository,
  ) {}

  async execute({
    accountId,
    ...data
  }: CreatePipelineGroupInput): Promise<PipelineGroupDTO> {
    // The default group comes first, so it never loses its name to this one.
    await this.groups.ensureDefault(accountId);
    return (await this.groups.create(accountId, data)).toJSON();
  }
}
