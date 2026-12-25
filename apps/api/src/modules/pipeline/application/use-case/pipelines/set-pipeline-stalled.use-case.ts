import { inject, injectable } from "tsyringe";
import type { PipelineDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { SetPipelineStalledDTO } from "@modules/pipeline/application/dto/pipeline.dto";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

export interface SetPipelineStalledInput extends SetPipelineStalledDTO {
  accountId: string;
  id: string;
}

/** How many days in a stage make a deal of the pipeline stalled; null stops
 *  telling. A deal already told of its stay is not told again. */
@injectable()
export class SetPipelineStalledUseCase {
  constructor(
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
  ) {}

  async execute({
    accountId,
    id,
    days,
  }: SetPipelineStalledInput): Promise<PipelineDTO> {
    const pipeline = await this.pipelines.setStalledDays(accountId, id, days);
    if (!pipeline) throw pipelineNotFound();
    return pipeline.toJSON();
  }
}
