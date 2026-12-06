import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { SetDealTagsUseCase } from "./set-deal-tags.use-case";

describe("SetDealTagsUseCase", () => {
  it("sets the deal's own tags, and refuses another account's tag or deal", async () => {
    const { deals, pipelineId, base } = await boardWorld();
    const tags = new InMemoryTagsRepository();
    const sut = new SetDealTagsUseCase(deals, tags);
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
    });
    expect(card.dealTags).toEqual([
      { id: hot.id, label: "Quente", color: "red" },
    ]);

    const foreign = tags.seed({ accountId: "b" });
    await expect(
      sut.execute({ accountId: "a", id: deal.id, tagIds: [foreign.id] }),
    ).rejects.toMatchObject({ code: ErrorCodes.TAG_NOT_FOUND });
    await expect(
      sut.execute({ accountId: "b", id: deal.id, tagIds: [] }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
  });
});
