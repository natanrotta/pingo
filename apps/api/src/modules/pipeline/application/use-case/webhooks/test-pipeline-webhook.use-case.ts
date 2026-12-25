import { inject, injectable } from "tsyringe";
import type { PipelineWebhookTestResultDTO } from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { Contact } from "@modules/contacts/domain/entity/contact.entity";
import type { IContactsRepository } from "@modules/contacts/domain/repository/contacts-repository.interface";
import {
  ignoredWebhookKeys,
  readWebhookContact,
} from "@modules/pipeline/application/service/pipeline-webhook-contact.builder";
import { PipelineWebhookCustomFields } from "@modules/pipeline/application/service/pipeline-webhook-custom-fields";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelineWebhooksRepository } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import { pipelineWebhookNotFound } from "@modules/pipeline/domain/value-object/pipeline-errors";
import type { RecordKind } from "@modules/custom-fields/domain/value-object/record-kind";
import { ErrorCodes } from "@shared/error/error-codes";
import { openDealOf, webhookDealStage } from "./pipeline-webhook-form";

export interface TestPipelineWebhookInput {
  accountId: string;
  id: string;
  payload: Record<string, unknown>;
}

/**
 * A dry run of a submission to a webhook of the account, as its form is now:
 * what it would read of `payload`, the contact it would reuse, where the
 * deal would go, what each custom field would get. Nothing is written, nothing counted. Instead of failing, the
 * result's `error` is the code the real submission would answer (the token
 * aside: the owner is asking).
 */
@injectable()
export class TestPipelineWebhookUseCase {
  constructor(
    @inject(DI_TOKENS.PipelineWebhooksRepository)
    private readonly webhooks: IPipelineWebhooksRepository,
    @inject(DI_TOKENS.ContactsRepository)
    private readonly contacts: IContactsRepository,
    @inject(DI_TOKENS.PipelinesRepository)
    private readonly pipelines: IPipelinesRepository,
    @inject(DI_TOKENS.PipelineStagesRepository)
    private readonly stages: IPipelineStagesRepository,
    @inject(DI_TOKENS.DealsRepository)
    private readonly deals: IDealsRepository,
    @inject(PipelineWebhookCustomFields)
    private readonly customFields: PipelineWebhookCustomFields,
  ) {}

  async execute({
    accountId,
    id,
    payload,
  }: TestPipelineWebhookInput): Promise<PipelineWebhookTestResultDTO> {
    const webhook = await this.webhooks.findById(accountId, id);
    if (!webhook) throw pipelineWebhookNotFound();
    const { config } = webhook;
    const read = readWebhookContact(config.fields, payload);
    // The first one the receiver would meet wins.
    const errors: string[] = [];
    if (!config.isActive) errors.push(ErrorCodes.PIPELINE_WEBHOOK_PAUSED);
    if (!read.email && !read.phone) {
      errors.push(ErrorCodes.PIPELINE_WEBHOOK_CONTACT_UNREACHABLE);
    }

    let reused: Contact | null = null;
    if (read.email || read.phone) {
      const match = await this.contacts.findForImport(
        accountId,
        read.email,
        read.phone?.e164 ?? null,
      );
      if (match && !config.reuseContact) {
        errors.push(
          read.email && match.email === read.email
            ? ErrorCodes.CONTACT_EMAIL_TAKEN
            : ErrorCodes.CONTACT_PHONE_TAKEN,
        );
      } else if (
        match &&
        read.email &&
        match.email &&
        read.email !== match.email
      ) {
        // Found by the phone, with another e-mail.
        errors.push(ErrorCodes.CONTACT_PHONE_TAKEN);
      } else if (match) {
        reused = match;
      }
    }

    const openDealId =
      reused && config.mode === "CONTACT_AND_DEAL"
        ? await openDealOf(this.deals, accountId, config.pipelineId, reused.id)
        : null;
    const refOf = (kind: RecordKind, recordId: string | undefined | null) =>
      recordId ? { kind, accountId, id: recordId } : null;
    const customFields = [
      ...(await this.customFields.preview(
        accountId,
        "contact",
        refOf("contact", reused?.id),
        config.fields,
        payload,
      )),
      ...(await this.customFields.preview(
        accountId,
        "deal",
        refOf("deal", openDealId),
        config.fields,
        payload,
      )),
    ];

    return {
      contact: {
        name: read.name,
        phone: read.phone?.e164 ?? null,
        email: read.email,
      },
      existingContactName: reused?.name ?? null,
      deal:
        config.mode === "CONTACT_AND_DEAL"
          ? await this.dealPlace(accountId, config.pipelineId, config.stageId)
          : null,
      customFields,
      ignoredKeys: ignoredWebhookKeys(config.fields, payload),
      error: errors[0] ?? null,
    };
  }

  private async dealPlace(
    accountId: string,
    pipelineId: string,
    stageId: string | null,
  ): Promise<PipelineWebhookTestResultDTO["deal"]> {
    const [pipeline, stages] = await Promise.all([
      this.pipelines.findById(accountId, pipelineId),
      this.stages.listByPipeline(accountId, pipelineId),
    ]);
    const stage = webhookDealStage(stages, stageId);
    return pipeline && stage
      ? { pipelineName: pipeline.name, stageName: stage.name }
      : null;
  }
}
