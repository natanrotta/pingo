import { inject, injectable } from "tsyringe";
import type { PipelineWebhookListDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { IPipelineWebhooksRepository } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import { webhookDTO } from "./pipeline-webhook-form";

/** The webhooks of a pipeline of the account, the newest first, each with
 *  its token for its owner. */
@injectable()
export class ListPipelineWebhooksUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineWebhooksRepository)
    private readonly webhooks: IPipelineWebhooksRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
  ) {}

  async execute(
    accountId: string,
    pipelineId: string,
  ): Promise<PipelineWebhookListDTO> {
    if (!(await this.pipelines.findById(accountId, pipelineId))) {
      throw pipelineNotFound();
    }
    const webhooks = await this.webhooks.listByPipeline(accountId, pipelineId);
    return { webhooks: webhooks.map((hook) => webhookDTO(this.cipher, hook)) };
  }
}
