import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IPipelineGroupsRepository } from "@modules/pipeline/domain/repository/pipeline-groups-repository.interface";
import { pipelineGroupNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

/** Its origins move to the default group, which is never deleted. */
@injectable()
export class DeletePipelineGroupUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineGroupsRepository)
    private readonly groups: IPipelineGroupsRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<void> {
    const group = await this.groups.findById(accountId, id);
    if (!group) throw pipelineGroupNotFound();
    group.assertDeletable();
    const fallback = await this.groups.ensureDefault(accountId);
    if (!(await this.groups.delete(accountId, id, fallback.id))) {
      throw pipelineGroupNotFound();
    }
  }
}
