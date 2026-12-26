import { userOrigin } from "@modules/activity/domain/value-object/actor";
import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { InMemoryLostReasonsRepository } from "@modules/pipeline/test/in-memory-lost-reasons.repository";
import { webhookWorld } from "@modules/pipeline/test/pipeline-world";
import { BulkDealsUseCase } from "./bulk-deals.use-case";
import { MoveDealUseCase } from "./move-deal.use-case";
import { DeleteDealUseCase } from "./delete-deal.use-case";
import { UpdateDealStatusUseCase } from "./update-deal-status.use-case";

it("keeps other tags, scopes changes to a pipeline and records each change per deal", async () => {
  const { deals, stages, tags, pipelines, pipelineId, base, qualify } =
    await webhookWorld();
  const recorder = fakeDealHistory();
  const { history } = recorder;
  const bulk = new BulkDealsUseCase(
    deals,
    tags,
    new MoveDealUseCase(deals, stages, history),
    new UpdateDealStatusUseCase(
      deals,
      new InMemoryLostReasonsRepository(),
      stages,
      history,
    ),
    new DeleteDealUseCase(deals, pipelines, stages, history),
    history,
  );
  const old = tags.seed({ label: "Anterior" }),
    tag = tags.seed({ label: "VIP" });
  for (const t of [old, tag]) deals.tags.set(t.id, t.toJSON());
  const create = async () =>
    (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [old.id],
    }))!.id;
  const ids = [await create(), await create()];
  const origin = userOrigin("user");
  expect(
    (await bulk.execute("a", "other", origin, { action: "delete", ids }))
      .succeeded,
  ).toBe(0);
  const result = await bulk.execute("a", pipelineId, origin, {
    action: "tag",
    tagId: tag.id,
    ids: [...ids, "missing"],
  });
  expect(result.succeeded).toBe(2);
  expect(result.failed[0]?.id).toBe("missing");
  expect(
    (await deals.findCard("a", ids[0]!))?.dealTags.map((t) => t.id),
  ).toEqual([old.id, tag.id]);
  await bulk.execute("a", pipelineId, origin, {
    action: "untag",
    tagId: tag.id,
    ids,
  });
  expect(
    (await deals.findCard("a", ids[0]!))?.dealTags.map((t) => t.id),
  ).toEqual([old.id]);
  await bulk.execute("a", pipelineId, origin, {
    action: "status",
    status: "WON",
    ids,
  });
  await bulk.execute("a", pipelineId, origin, {
    action: "move",
    stageId: qualify.id,
    ids,
  });
  expect(await deals.listByStage("a", qualify.id)).toHaveLength(2);
  const lines = () =>
    recorder.events.map(({ type, origin: { batchId } }) => [type, batchId]);
  const batches = [...new Set(lines().map(([, batchId]) => batchId))];
  // Each request is one mass operation, with a line per deal it changed.
  expect(batches).toHaveLength(4);
  expect(lines()).toEqual(
    ["deal.tagged", "deal.untagged", "deal.won", "deal.reopened"].flatMap(
      (type, index) => [
        [type, batches[index]],
        [type, batches[index]],
      ],
    ),
  );
  expect(
    (await bulk.execute("a", pipelineId, origin, { action: "delete", ids }))
      .succeeded,
  ).toBe(2);
  expect(await deals.listByStage("a", qualify.id)).toHaveLength(0);
});
