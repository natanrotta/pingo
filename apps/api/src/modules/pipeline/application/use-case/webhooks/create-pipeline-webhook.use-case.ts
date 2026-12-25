import { inject, injectable } from "tsyringe";
import {
  PIPELINE_WEBHOOK_LIMITS,
  type PipelineWebhookDTO,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import type { SavePipelineWebhookDTO } from "@modules/pipeline/application/dto/pipeline-webhook.dto";
import { newWebhookPublicId } from "@modules/pipeline/application/service/pipeline-webhook-key.generator";
import type { IPipelineWebhooksRepository } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import {
  checkWebhookForm,
  sealedTokenFor,
  type WebhookFormDeps,
  webhookDTO,
} from "./pipeline-webhook-form";

export interface CreatePipelineWebhookInput extends SavePipelineWebhookDTO {
  accountId: string;
  /** From the URL; the body's `pipelineId` is ignored here. */
  pipelineId: string;
}

/** A new webhook in a pipeline of the account, with a public id of its own
 *  and, when asked, a token. At most `PIPELINE_WEBHOOK_LIMITS.perPipeline`
 *  per pipeline (409 `PIPELINE_WEBHOOK_LIMIT`). */
@injectable()
export class CreatePipelineWebhookUseCase {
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
    pipelineId,
    ...form
  }: CreatePipelineWebhookInput): Promise<PipelineWebhookDTO> {
    const data = await checkWebhookForm(
      this.formDeps(),
      accountId,
      pipelineId,
      form,
    );
    const publicId = newWebhookPublicId();
    const webhook = await this.webhooks.create(
      accountId,
      {
        ...data,
        publicId,
        sealedToken: sealedTokenFor(
          this.cipher,
          publicId,
          form.requireToken,
          null,
        ),
      },
      PIPELINE_WEBHOOK_LIMITS.perPipeline,
    );
    // Deleted between the check and the write.
    if (!webhook) throw pipelineNotFound();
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
