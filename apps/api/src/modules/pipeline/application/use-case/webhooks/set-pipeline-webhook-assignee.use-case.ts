import { inject, injectable } from "tsyringe";
import type { PipelineWebhookDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { SetPipelineWebhookAssigneeDTO } from "@modules/pipeline/application/dto/pipeline-webhook.dto";
import type { ILeadAssigneesRepository } from "@modules/pipeline/domain/repository/lead-assignees-repository.interface";
import type { IPipelineWebhooksRepository } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import {
  leadAssigneeUnavailable,
  pipelineWebhookNotFound,
} from "@modules/pipeline/domain/value-object/pipeline-errors";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";
import { webhookDTO } from "./pipeline-webhook-form";

export interface SetPipelineWebhookAssigneeInput extends SetPipelineWebhookAssigneeDTO {
  accountId: string;
  id: string;
}

/** Who gets the leads of a webhook: an agent that is on, a member of the
 *  account or nobody. The deals it made before stay with who has them. */
@injectable()
export class SetPipelineWebhookAssigneeUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineWebhooksRepository)
    private readonly webhooks: IPipelineWebhooksRepository,
    @inject(DI_TOKENS.LeadAssigneesRepository)
    private readonly assignees: ILeadAssigneesRepository,
    @inject(DI_TOKENS.SecretCipher)
    private readonly cipher: IContentCipher,
  ) {}

  async execute({
    accountId,
    id,
    assignee,
  }: SetPipelineWebhookAssigneeInput): Promise<PipelineWebhookDTO> {
    if (assignee && !(await this.assignees.isAvailable(accountId, assignee))) {
      throw leadAssigneeUnavailable(assignee.type);
    }
    const webhook = await this.webhooks.setAssignee(accountId, id, assignee);
    if (!webhook) throw pipelineWebhookNotFound();
    return webhookDTO(this.cipher, webhook);
  }
}
