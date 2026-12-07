import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

/** For good, with its stages and deals; the contacts stay. */
@injectable()
export class DeletePipelineUseCase {
  constructor(
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<void> {
    if (!(await this.pipelines.delete(accountId, id))) throw pipelineNotFound();
  }
}
