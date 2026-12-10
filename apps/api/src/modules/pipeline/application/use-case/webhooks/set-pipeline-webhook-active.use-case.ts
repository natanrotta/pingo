import { inject, injectable } from "tsyringe";
import type { PipelineWebhookDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IPipelineWebhooksRepository } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import { pipelineWebhookNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import { webhookDTO } from "./pipeline-webhook-form";

export interface SetPipelineWebhookActiveInput {
  accountId: string;
  id: string;
  isActive: boolean;
}

/** Pauses or resumes a webhook of the account: paused, its submissions are
 *  refused (409 `PIPELINE_WEBHOOK_PAUSED`) from the next one on. */
@injectable()
export class SetPipelineWebhookActiveUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineWebhooksRepository)
    private readonly webhooks: IPipelineWebhooksRepository,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
  ) {}

  async execute({
    accountId,
    id,
    isActive,
  }: SetPipelineWebhookActiveInput): Promise<PipelineWebhookDTO> {
    const webhook = await this.webhooks.setActive(accountId, id, isActive);
    if (!webhook) throw pipelineWebhookNotFound();
    return webhookDTO(this.cipher, webhook);
  }
}
