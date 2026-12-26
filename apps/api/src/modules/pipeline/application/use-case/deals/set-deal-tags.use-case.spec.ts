import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { SetDealTagsUseCase } from "./set-deal-tags.use-case";

describe("SetDealTagsUseCase", () => {
  it("sets the deal's own tags, records what changed, and refuses another account's tag or deal", async () => {
    const { deals, pipelineId, base } = await boardWorld();
    const tags = new InMemoryTagsRepository();
    const recorder = fakeDealHistory();
    const sut = new SetDealTagsUseCase(deals, tags, recorder.history);
    const hot = tags.seed({ label: "Quente", color: "red" });
    deals.tags.set(hot.id, { id: hot.id, label: "Quente", color: "red" });
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;

    const card = await sut.execute({
      accountId: "a",
      id: deal.id,
      tagIds: [hot.id],
      origin: SYSTEM_ORIGIN,
    });
    expect(card.dealTags).toEqual([
      { id: hot.id, label: "Quente", color: "red" },
    ]);

    const foreign = tags.seed({ accountId: "b" });
    await expect(
      sut.execute({
        accountId: "a",
        id: deal.id,
        tagIds: [foreign.id],
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_NOT_FOUND });
    await expect(
      sut.execute({
        accountId: "b",
        id: deal.id,
        tagIds: [],
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    // The same tags again change nothing, and a swap says both sides.
    const cold = tags.seed({ label: "Frio", color: "blue" });
    deals.tags.set(cold.id, { id: cold.id, label: "Frio", color: "blue" });
    const set = (tagId: string) =>
      sut.execute({
        accountId: "a",
        id: deal.id,
        tagIds: [tagId],
        origin: SYSTEM_ORIGIN,
      });
    await set(hot.id);
    await set(cold.id);
    expect(recorder.events).toEqual([
      expect.objectContaining({
        accountId: "a",
        dealId: deal.id,
        contactId: "c1",
        origin: SYSTEM_ORIGIN,
        type: "deal.tagged",
        payload: { tags: [{ id: hot.id, label: "Quente" }] },
      }),
      expect.objectContaining({
        type: "deal.tagged",
        payload: { tags: [{ id: cold.id, label: "Frio" }] },
      }),
      expect.objectContaining({
        type: "deal.untagged",
        payload: { tags: [{ id: hot.id, label: "Quente" }] },
      }),
    ]);
  });
});
