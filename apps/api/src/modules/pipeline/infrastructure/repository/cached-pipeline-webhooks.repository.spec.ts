import { InMemoryPipelineWebhooksRepository } from "@modules/pipeline/test/in-memory-pipeline-webhooks.repository";
import { InMemoryCacheProvider } from "@test/mocks/in-memory-cache.provider";
import {
  CachedPipelineWebhooksRepository,
  PIPELINE_WEBHOOK_SECOND_EVICTION_MS,
  pipelineWebhookCacheKey,
} from "./cached-pipeline-webhooks.repository";

const setup = (cacheOpts: { failing?: boolean } = {}) => {
  const inner = new InMemoryPipelineWebhooksRepository();
  const cache = new InMemoryCacheProvider(cacheOpts);
  const sut = new CachedPipelineWebhooksRepository(inner, cache);
  const webhook = inner.seed({ accountId: "a", publicId: "wh_1" });
  const findConfig = vi.spyOn(inner, "findConfigInternal");
  const key = pipelineWebhookCacheKey("wh_1");
  const form = {
    pipelineId: "p1",
    name: "Novo",
    mode: "CONTACT" as const,
    stageId: null,
    fields: [{ key: "mail", field: "email" as const }],
    contactTagIds: [],
    dealTagIds: [],
    reuseContact: false,
    sealedToken: null,
  };
  return { inner, cache, sut, webhook, findConfig, key, form };
};

describe("CachedPipelineWebhooksRepository", () => {
  it("serves the config of a public id from the cache after the first read", async () => {
    const { sut, cache, findConfig, key, webhook } = setup();

    const first = await sut.findConfigInternal("wh_1");
    expect(first).toEqual(webhook.config);
    expect(cache.has(key)).toBe(true);
    expect(await sut.findConfigInternal("wh_1")).toEqual(first);
    expect(findConfig).toHaveBeenCalledTimes(1);
  });

  it("never caches an unknown public id", async () => {
    const { sut, cache } = setup();
    expect(await sut.findConfigInternal("wh_nope")).toBeNull();
    expect(cache.has(pipelineWebhookCacheKey("wh_nope"))).toBe(false);
  });

  it("every write of the dashboard evicts the entry, so the next read is the new config", async () => {
    const { sut, cache, key, webhook, form, findConfig } = setup();

    await sut.findConfigInternal("wh_1");
    await sut.update("a", webhook.id, form, 20);
    expect(cache.has(key)).toBe(false);
    expect(await sut.findConfigInternal("wh_1")).toMatchObject({
      reuseContact: false,
      fields: form.fields,
    });

    await sut.update("a", webhook.id, { ...form, pipelineId: "p2" }, 20);
    expect(cache.has(key)).toBe(false);
    expect((await sut.findConfigInternal("wh_1"))?.pipelineId).toBe("p2");

    await sut.setActive("a", webhook.id, false);
    expect(cache.has(key)).toBe(false);
    expect((await sut.findConfigInternal("wh_1"))?.isActive).toBe(false);

    const target = { type: "agent" as const, agentId: "ag-1" };
    await sut.setAssignee("a", webhook.id, target);
    expect(cache.has(key)).toBe(false);
    expect((await sut.findConfigInternal("wh_1"))?.assignee).toEqual(target);
    // Read back from the cache, the same.
    expect((await sut.findConfigInternal("wh_1"))?.assignee).toEqual(target);

    await sut.delete("a", webhook.id);
    expect(cache.has(key)).toBe(false);
    expect(await sut.findConfigInternal("wh_1")).toBeNull();
    expect(findConfig).toHaveBeenCalledTimes(6);
  });

  it("evicts once more a moment after a write, so a read that raced it cannot keep the old config", async () => {
    vi.useFakeTimers();
    try {
      const { sut, cache, key, webhook, form } = setup();
      await sut.update("a", webhook.id, form, 20);
      // A submission read the row before the write and caches it after the eviction.
      await cache.set(
        key,
        JSON.stringify({ ...webhook.config, sealedToken: "old" }),
        300,
      );

      vi.advanceTimersByTime(PIPELINE_WEBHOOK_SECOND_EVICTION_MS);
      await vi.waitFor(() => expect(cache.has(key)).toBe(false));
    } finally {
      vi.useRealTimers();
    }
  });

  it("a write that finds nothing (another account) keeps the entry", async () => {
    const { sut, cache, key, webhook, form } = setup();
    await sut.findConfigInternal("wh_1");

    expect(await sut.update("b", webhook.id, form, 20)).toBeNull();
    expect(await sut.setActive("b", webhook.id, false)).toBeNull();
    expect(await sut.delete("b", webhook.id)).toBeNull();
    expect(cache.has(key)).toBe(true);
  });

  it("counting a submission keeps the entry, unless the webhook is paused or gone", async () => {
    const { sut, inner, cache, key, webhook } = setup();
    await sut.findConfigInternal("wh_1");

    expect(await sut.recordReceiptInternal("wh_1", new Date())).toBe(
      "recorded",
    );
    expect(cache.has(key)).toBe(true);

    // Paused behind the cache's back (the entry is stale): evicted.
    await inner.setActive("a", webhook.id, false);
    expect(await sut.recordReceiptInternal("wh_1", new Date())).toBe("paused");
    expect(cache.has(key)).toBe(false);

    await sut.findConfigInternal("wh_1");
    await inner.delete("a", webhook.id);
    expect(await sut.recordReceiptInternal("wh_1", new Date())).toBe("gone");
    expect(cache.has(key)).toBe(false);
  });

  it("a corrupt entry is reloaded", async () => {
    const { sut, cache, key, webhook } = setup();
    await cache.set(key, JSON.stringify({ id: webhook.id, mode: "X" }));
    expect(await sut.findConfigInternal("wh_1")).toEqual(webhook.config);
  });

  it("an entry of the version before the assignee is reloaded", async () => {
    const { sut, cache, key, webhook } = setup();
    const { assignee: _assignee, name: _name, ...old } = webhook.config;
    await cache.set(key, JSON.stringify(old));
    expect(await sut.findConfigInternal("wh_1")).toEqual(webhook.config);
  });

  it("fails open: the cache down is a read of the database, and writes still work", async () => {
    const { sut, webhook, findConfig } = setup({ failing: true });
    expect(await sut.findConfigInternal("wh_1")).toEqual(webhook.config);
    expect(await sut.findConfigInternal("wh_1")).toEqual(webhook.config);
    expect(findConfig).toHaveBeenCalledTimes(2);
    expect(await sut.setActive("a", webhook.id, false)).not.toBeNull();
  });
});
