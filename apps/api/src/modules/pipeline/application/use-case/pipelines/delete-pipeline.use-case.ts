import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { ChangeOrigin } from "@modules/activity/domain/value-object/actor";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

/** For good, with its stages and deals, each deal with its event; the
 *  contacts stay. */
@injectable()
export class DeletePipelineUseCase {
  constructor(
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
  ) {}

  async execute(
    accountId: string,
    id: string,
    origin: ChangeOrigin,
  ): Promise<void> {
    if (!(await this.pipelines.delete(accountId, id, origin)))
      throw pipelineNotFound();
  }
}
