import { inject, injectable } from "tsyringe";
import {
  PIPELINE_WEBHOOK_MODES,
  type PipelineWebhookMode,
} from "@pingo/shared-types";
import { DI_TOKENS } from "@core/container/tokens";
import type { AssigneeTarget } from "@modules/activity/domain/value-object/actor";
import {
  type PipelineWebhook,
  type PipelineWebhookConfig,
  webhookLineOf,
} from "@modules/pipeline/domain/entity/pipeline-webhook.entity";
import type {
  IPipelineWebhooksRepository,
  NewPipelineWebhookData,
  PipelineWebhookData,
  PipelineWebhookReceipt,
} from "@modules/pipeline/domain/repository/pipeline-webhooks-repository.interface";
import type { ICacheProvider } from "@shared/provider/cache-provider.interface";
import {
  type CacheCodec,
  invalidateCache,
  withCache,
} from "@shared/util/with-cache";
import { PrismaPipelineWebhooksRepository } from "./prisma-pipeline-webhooks.repository";

/** How long a config may outlive a write whose eviction failed (the cache is
 *  fail-open), and how often a busy webhook reads the database. */
export const PIPELINE_WEBHOOK_CACHE_TTL_SECONDS = 300;

/** A submission that read the database just before a write may put the old
 *  config back after the write's eviction: a second eviction, this much
 *  later, takes it out (a rotated token stops working within seconds, not
 *  at the end of the TTL). */
export const PIPELINE_WEBHOOK_SECOND_EVICTION_MS = 2_000;

/** Keyed by the public id: the receiver knows nothing else. */
export const pipelineWebhookCacheKey = (publicId: string): string =>
  `pipeline-webhook:${publicId}`;

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isTarget = (value: unknown): value is AssigneeTarget => {
  if (value === null) return true;
  const target = (value ?? {}) as Record<string, unknown>;
  return target["type"] === "user"
    ? typeof target["userId"] === "string"
    : target["type"] === "agent" && typeof target["agentId"] === "string";
};

const configCodec: CacheCodec<PipelineWebhookConfig> = {
  serialize: (config) => config,
  deserialize: (raw) => {
    const config = raw as Partial<PipelineWebhookConfig>;
    const valid =
      typeof config.id === "string" &&
      typeof config.accountId === "string" &&
      typeof config.pipelineId === "string" &&
      typeof config.publicId === "string" &&
      typeof config.name === "string" &&
      PIPELINE_WEBHOOK_MODES.includes(config.mode as PipelineWebhookMode) &&
      (config.stageId === null || typeof config.stageId === "string") &&
      Array.isArray(config.fields) &&
      config.fields.every((line) => webhookLineOf(line) !== null) &&
      isStrings(config.contactTagIds) &&
      isStrings(config.dealTagIds) &&
      typeof config.reuseContact === "boolean" &&
      typeof config.isActive === "boolean" &&
      isTarget(config.assignee) &&
      (config.sealedToken === null || typeof config.sealedToken === "string");
    if (!valid) throw new Error("Not a webhook config"); // withCache reloads it
    return config as PipelineWebhookConfig;
  },
};

/**
 * Read-aside cache over `PrismaPipelineWebhooksRepository` (BASELINE R8): the
 * public receiver reads a webhook's config by its public id from Redis, not
 * from the database on every submission. Every write of the dashboard
 * (update, a move to another pipeline included, pause, assignee, delete) evicts the
 * entry, so the next submission reads the new config. A create evicts
 * nothing: an unknown public id is never cached. Counting a submission
 * evicts nothing either, unless it finds the webhook paused or gone (a
 * deleted pipeline takes its webhooks with no write here). Fail-open: the
 * cache down is a read of the database.
 */
@injectable()
export class CachedPipelineWebhooksRepository implements IPipelineWebhooksRepository {
  constructor(
    @inject(PrismaPipelineWebhooksRepository)
    private readonly inner: IPipelineWebhooksRepository,
    @inject(DI_TOKENS.CacheProvider)
    private readonly cache: ICacheProvider,
  ) {}

  findConfigInternal(publicId: string): Promise<PipelineWebhookConfig | null> {
    return withCache(
      this.cache,
      pipelineWebhookCacheKey(publicId),
      PIPELINE_WEBHOOK_CACHE_TTL_SECONDS,
      () => this.inner.findConfigInternal(publicId),
      configCodec,
    );
  }

  async recordReceiptInternal(
    publicId: string,
    at: Date,
  ): Promise<PipelineWebhookReceipt> {
    const receipt = await this.inner.recordReceiptInternal(publicId, at);
    if (receipt !== "recorded") await this.evict(publicId);
    return receipt;
  }

  async update(
    accountId: string,
    id: string,
    data: PipelineWebhookData,
    max: number,
  ): Promise<PipelineWebhook | null> {
    const webhook = await this.inner.update(accountId, id, data, max);
    if (webhook) await this.evict(webhook.publicId);
    return webhook;
  }

  async setActive(
    accountId: string,
    id: string,
    isActive: boolean,
  ): Promise<PipelineWebhook | null> {
    const webhook = await this.inner.setActive(accountId, id, isActive);
    if (webhook) await this.evict(webhook.publicId);
    return webhook;
  }

  async setAssignee(
    accountId: string,
    id: string,
    assignee: AssigneeTarget,
  ): Promise<PipelineWebhook | null> {
    const webhook = await this.inner.setAssignee(accountId, id, assignee);
    if (webhook) await this.evict(webhook.publicId);
    return webhook;
  }

  async delete(accountId: string, id: string): Promise<PipelineWebhook | null> {
    const webhook = await this.inner.delete(accountId, id);
    if (webhook) await this.evict(webhook.publicId);
    return webhook;
  }

  // ── Uncached (delegate): the dashboard's reads, and a new public id ──────

  listByPipeline(
    accountId: string,
    pipelineId: string,
  ): Promise<PipelineWebhook[]> {
    return this.inner.listByPipeline(accountId, pipelineId);
  }

  findById(accountId: string, id: string): Promise<PipelineWebhook | null> {
    return this.inner.findById(accountId, id);
  }

  create(
    accountId: string,
    data: NewPipelineWebhookData,
    max: number,
  ): Promise<PipelineWebhook | null> {
    return this.inner.create(accountId, data, max);
  }

  /** Now, and once more a moment later (`PIPELINE_WEBHOOK_SECOND_EVICTION_MS`). */
  private async evict(publicId: string): Promise<void> {
    const key = pipelineWebhookCacheKey(publicId);
    await invalidateCache(this.cache, key);
    setTimeout(() => {
      void invalidateCache(this.cache, key);
    }, PIPELINE_WEBHOOK_SECOND_EVICTION_MS).unref();
  }
}
