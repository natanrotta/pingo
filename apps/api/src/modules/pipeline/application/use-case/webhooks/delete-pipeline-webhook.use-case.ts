import { inject, injectable } from "tsyringe";
import { DI_TOKENS } from "@core/container/tokens";
import type { IPipelineWebhooksRepository } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import { pipelineWebhookNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";

/** Deletes a webhook of the account for good: its URL answers 404 from the
 *  next submission on, and its public id is never given again. */
@injectable()
export class DeletePipelineWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineWebhooksRepository)
    private readonly webhooks: IPipelineWebhooksRepository,
  ) {}

  async execute(accountId: string, id: string): Promise<void> {
    if (!(await this.webhooks.delete(accountId, id))) {
      throw pipelineWebhookNotFound();
    }
  }
}
