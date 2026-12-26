import { inject, injectable } from "tsyringe";
import type { PipelineWebhookAssigneesDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ILeadAssigneesRepository } from "@modules/pipeline/domain/repository/lead-assignees-repository.interface";

/** Whom a webhook of the account can give its leads to. */
@injectable()
export class ListLeadAssigneesUseCase {
  constructor(
    @inject(DI_TOKENS.LeadAssigneesRepository)
    private readonly assignees: ILeadAssigneesRepository,
  ) {}

  async execute(accountId: string): Promise<PipelineWebhookAssigneesDTO> {
    return { assignees: await this.assignees.list(accountId) };
  }
}
