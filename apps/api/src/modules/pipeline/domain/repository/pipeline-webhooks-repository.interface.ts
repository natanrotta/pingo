import type {
  PipelineWebhookFieldMapDTO,
  PipelineWebhookMode,
} from "@pingo/shared-types";
import type { AssigneeTarget } from "@modules/activity/domain/value-object/actor";
import type {
  PipelineWebhook,
  PipelineWebhookConfig,
} from "../entity/pipeline-webhook.entity";

/** The whole form of a webhook, as checked by the use case. */
export interface PipelineWebhookData {
  pipelineId: string;
  name: string;
  mode: PipelineWebhookMode;
  /** A stage of `pipelineId` other than Concluído; null in `CONTACT`. */
  stageId: string | null;
  fields: PipelineWebhookFieldMapDTO[];
  contactTagIds: string[];
  dealTagIds: string[];
  reuseContact: boolean;
  sealedToken: string | null;
}

export interface NewPipelineWebhookData extends PipelineWebhookData {
  publicId: string;
}

/** What `recordReceiptInternal` found: counted, paused (nothing counted), or
 *  gone (deleted, or its pipeline was). */
export type PipelineWebhookReceipt = "recorded" | "paused" | "gone";

/**
 * The inbound webhooks of the pipelines. A webhook goes with its pipeline
 * (cascade), and a deleted stage only clears `stageId`. A pipeline holds at
 * most `max` webhooks (409 `PIPELINE_WEBHOOK_LIMIT`), counted under a lock on
 * the pipeline so two saves at once cannot both pass.
 */
export interface IPipelineWebhooksRepository {
  /** The newest first. */
  listByPipeline(
    accountId: string,
    pipelineId: string,
  ): Promise<PipelineWebhook[]>;
  findById(accountId: string, id: string): Promise<PipelineWebhook | null>;
  /** Null when the pipeline is not the account's. */
  create(
    accountId: string,
    data: NewPipelineWebhookData,
    max: number,
  ): Promise<PipelineWebhook | null>;
  /** The whole form; a new `pipelineId` is counted like `create`. Null when
   *  the webhook, or the pipeline it goes to, is not the account's. */
  update(
    accountId: string,
    id: string,
    data: PipelineWebhookData,
    max: number,
  ): Promise<PipelineWebhook | null>;
  setActive(
    accountId: string,
    id: string,
    isActive: boolean,
  ): Promise<PipelineWebhook | null>;
  /** Who gets its leads, already checked. */
  setAssignee(
    accountId: string,
    id: string,
    assignee: AssigneeTarget,
  ): Promise<PipelineWebhook | null>;
  /** The webhook deleted, or null when it is not the account's. */
  delete(accountId: string, id: string): Promise<PipelineWebhook | null>;
  /** System-triggered (the public URL carries no account): the config of
   *  the webhook with this public id, whatever its account. */
  findConfigInternal(publicId: string): Promise<PipelineWebhookConfig | null>;
  /** Counts one submission of the active webhook with this public id, in one
   *  statement: one paused or deleted since its config was read counts
   *  nothing. */
  recordReceiptInternal(
    publicId: string,
    at: Date,
  ): Promise<PipelineWebhookReceipt>;
}
