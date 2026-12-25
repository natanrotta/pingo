import { inject, injectable } from "tsyringe";
import {
  PIPELINE_WEBHOOK_LIMITS,
  type PipelineWebhookDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import type { SavePipelineWebhookDTO } from "@modules/pipeline/application/dto/pipeline-webhook.dto";
import type { IPipelineWebhooksRepository } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineWebhookNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import {
  checkWebhookForm,
  sealedTokenFor,
  type WebhookFormDeps,
  webhookDTO,
} from "./pipeline-webhook-form";

export interface UpdatePipelineWebhookInput extends SavePipelineWebhookDTO {
  accountId: string;
  id: string;
}

/** The whole form of a webhook of the account. A `pipelineId` moves it to
 *  another pipeline of the account (counted like a create there). The public
 *  id never changes; the token is kept while it stays required. The next
 *  submission reads the new form (the cache entry is evicted). */
@injectable()
export class UpdatePipelineWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineWebhooksRepository)
    private readonly webhooks: IPipelineWebhooksRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.TagsRepository)
    private readonly tags: ITagsRepository,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
    @inject(DI_TOKENS.CustomFieldTemplatesRepository)
    private readonly customTemplates: ICustomFieldTemplatesRepository,
  ) {}

  async execute({
    accountId,
    id,
    ...form
  }: UpdatePipelineWebhookInput): Promise<PipelineWebhookDTO> {
    const current = await this.webhooks.findById(accountId, id);
    if (!current) throw pipelineWebhookNotFound();
    const data = await checkWebhookForm(
      this.formDeps(),
      accountId,
      form.pipelineId ?? current.pipelineId,
      form,
    );
    const webhook = await this.webhooks.update(
      accountId,
      id,
      {
        ...data,
        sealedToken: sealedTokenFor(
          this.cipher,
          current.publicId,
          form.requireToken,
          current.sealedToken,
        ),
      },
      PIPELINE_WEBHOOK_LIMITS.perPipeline,
    );
    // Deleted (or its pipeline) between the read and the write.
    if (!webhook) throw pipelineWebhookNotFound();
    return webhookDTO(this.cipher, webhook);
  }

  private formDeps(): WebhookFormDeps {
    return {
      pipelines: this.pipelines,
      stages: this.stages,
      tags: this.tags,
      customTemplates: this.customTemplates,
    };
  }
}
