import {
  isPipelineWebhookCustomLine,
  type PipelineWebhookDTO,
  type PipelineWebhookFieldMapDTO,
} from "@pingo/shared-types";
import { assertAccountTags } from "@modules/contacts/application/service/contact-input";
import type { ITagsRepository } from "@modules/contacts/domain/repository/tags-repository.interface";
import type { ICustomFieldTemplatesRepository } from "@modules/custom-fields/domain/repository/custom-field-templates-repository.interface";
import {
  customFieldNotFound,
  customTemplateNotFound,
} from "@modules/custom-fields/domain/value-object/custom-field-errors";
import type { SavePipelineWebhookDTO } from "@modules/pipeline/application/dto/pipeline-webhook.dto";
import { newWebhookToken } from "@modules/pipeline/application/service/pipeline-webhook-key.generator";
import type { PipelineStage } from "@modules/pipeline/domain/entity/pipeline-stage.entity";
import {
  assertWebhookFields,
  type PipelineWebhook,
  webhookTokenContext,
} from "@modules/pipeline/domain/entity/pipeline-webhook.entity";
import type { PipelineWebhookData } from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import type { IDealsRepository } from "@modules/pipeline/domain/repository/deals-repository.interface";
import type { IPipelineStagesRepository } from "@modules/pipeline/domain/repository/pipeline-stages-repository.interface";
import type { IPipelinesRepository } from "@modules/pipeline/domain/repository/pipelines-repository.interface";
import {
  dealStatusStageMismatch,
  pipelineNotFound,
  pipelineStageNotFound,
} from "@modules/pipeline/domain/value-object/pipeline-errors";
import type { IContentCipher } from "@shared/provider/content-cipher.interface";

/** What the create and the update read and check of the form. */
export interface WebhookFormDeps {
  pipelines: IPipelinesRepository;
  stages: IPipelineStagesRepository;
  tags: ITagsRepository;
  customTemplates: ICustomFieldTemplatesRepository;
}

/** Every custom field mapped is one its template has now, in a template of the
 *  account. An archived one is kept: it receives again when it is back. */
async function assertMappedCustomFields(
  templates: ICustomFieldTemplatesRepository,
  accountId: string,
  fields: PipelineWebhookFieldMapDTO[],
): Promise<void> {
  const lines = fields.filter(isPipelineWebhookCustomLine);
  if (lines.length === 0) return;
  const found = await templates.findByIds(accountId, [
    ...new Set(lines.map(({ templateId }) => templateId)),
  ]);
  const byId = new Map(found.map((template) => [template.id, template]));
  for (const { templateId, fieldId } of lines) {
    const template = byId.get(templateId);
    if (!template) throw customTemplateNotFound();
    if (!template.fields.some(({ id }) => id === fieldId)) {
      throw customFieldNotFound();
    }
  }
}

/** The form checked against the account, without the token: the pipeline
 *  is the account's (404 `PIPELINE_NOT_FOUND`); in `CONTACT_AND_DEAL` the
 *  stage is one of its stages (404 `PIPELINE_STAGE_NOT_FOUND`) other than
 *  Concluído (409 `DEAL_STATUS_STAGE_MISMATCH`), in `CONTACT` none is kept;
 *  the tags are the account's (404 `TAG_NOT_FOUND`); the mapping reaches
 *  someone (422 `PIPELINE_WEBHOOK_INVALID_MAPPING`) and its custom fields
 *  exist (404 `CUSTOM_FIELD_TEMPLATE_NOT_FOUND`, `CUSTOM_FIELD_NOT_FOUND`);
 *  in `CONTACT` the ones of the deal are dropped. */
export async function checkWebhookForm(
  { pipelines, stages, tags, customTemplates }: WebhookFormDeps,
  accountId: string,
  pipelineId: string,
  form: SavePipelineWebhookDTO,
): Promise<Omit<PipelineWebhookData, "sealedToken">> {
  const fields = form.fields.filter(
    (line) =>
      form.mode === "CONTACT_AND_DEAL" ||
      !isPipelineWebhookCustomLine(line) ||
      line.kind === "contact",
  );
  assertWebhookFields(fields);
  if (!(await pipelines.findById(accountId, pipelineId))) {
    throw pipelineNotFound();
  }
  let stageId: string | null = null;
  if (form.mode === "CONTACT_AND_DEAL") {
    const stage = (await stages.listByPipeline(accountId, pipelineId)).find(
      ({ id }) => id === form.stageId,
    );
    if (!stage) throw pipelineStageNotFound();
    if (stage.isExit) throw dealStatusStageMismatch();
    stageId = stage.id;
  }
  await assertAccountTags(tags, accountId, [
    ...new Set([...form.contactTagIds, ...form.dealTagIds]),
  ]);
  await assertMappedCustomFields(customTemplates, accountId, fields);
  return {
    pipelineId,
    name: form.name,
    mode: form.mode,
    stageId,
    fields,
    contactTagIds: form.contactTagIds,
    dealTagIds: form.dealTagIds,
    reuseContact: form.reuseContact,
  };
}

/** Turned on: a new token, or the one it has. Off: none. */
export function sealedTokenFor(
  cipher: IContentCipher,
  publicId: string,
  requireToken: boolean,
  current: string | null,
): string | null {
  if (!requireToken) return null;
  return (
    current ?? cipher.seal(webhookTokenContext(publicId), newWebhookToken())
  );
}

/** The webhook as its owner sees it, with its token opened. A token that no
 *  longer opens (another key) shows as none; the receiver refuses it. */
export function webhookDTO(
  cipher: IContentCipher,
  webhook: PipelineWebhook,
): PipelineWebhookDTO {
  const token = webhook.sealedToken
    ? cipher.open(webhookTokenContext(webhook.publicId), webhook.sealedToken)
    : null;
  return webhook.toJSON(token);
}

/** Where a submission's deal goes: the stage picked while it is one of the
 *  pipeline's open stages, else the entry one. Null when the pipeline has
 *  no stage (it is gone). */
export function webhookDealStage(
  stages: PipelineStage[],
  stageId: string | null,
): PipelineStage | null {
  const picked = stages.find(({ id }) => id === stageId);
  if (picked && !picked.isExit) return picked;
  return stages.find(({ kind }) => kind === "ENTRY") ?? null;
}

/** The open deal a reused contact has in the pipeline, which it keeps. */
export async function openDealOf(
  deals: IDealsRepository,
  accountId: string,
  pipelineId: string,
  contactId: string,
): Promise<string | null> {
  const { cards } = await deals.listColumn(accountId, {
    pipelineId,
    filter: { contactId, statuses: ["OPEN"] },
    sort: "manual",
    limit: 1,
  });
  return cards[0]?.id ?? null;
}
