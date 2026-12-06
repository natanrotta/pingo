import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { ListDealsUseCase } from "./list-deals.use-case";

describe("ListDealsUseCase", () => {
  const setup = async () => {
    const world = await boardWorld();
    const sut = new ListDealsUseCase(world.stages, world.deals);
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const deal = await world.deals.create("a", {
        pipelineId: world.pipelineId,
        stageId: world.base.id,
        contactId: "c1",
        tagIds: [],
      });
      ids.unshift(deal!.id);
    }
    return { ...world, sut, ids };
  };

  it("pages a column with the cursor it hands out, newest on top", async () => {
    const { sut, pipelineId, base, ids } = await setup();
    const input = {
      accountId: "a",
      pipelineId,
      stageId: base.id,
      sort: "manual" as const,
      limit: 2,
    };
    const first = await sut.execute(input);
    expect(first.deals.map((deal) => deal.id)).toEqual(ids.slice(0, 2));
    expect(first.deals[0]).toMatchObject({
      contact: { id: "c1", name: "Ana" },
      status: "OPEN",
    });
    const second = await sut.execute({ ...input, cursor: first.nextCursor! });
    expect(second.deals.map((deal) => deal.id)).toEqual(ids.slice(2));
    expect(second.nextCursor).toBeNull();
  });

  it("refuses a cursor of another order, a stage of another origin, and another account", async () => {
    const { sut, pipelineId, base, ids } = await setup();
    const input = {
      accountId: "a",
      pipelineId,
      stageId: base.id,
      sort: "manual" as const,
      limit: 1,
    };
    const { nextCursor } = await sut.execute(input);
    expect(nextCursor).not.toBeNull();
    await expect(
      sut.execute({ ...input, sort: "longestInStage", cursor: nextCursor! }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      sut.execute({ ...input, stageId: ids[0]! }),
    ).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND,
    });
    await expect(
      sut.execute({ ...input, accountId: "b" }),
    ).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_NOT_FOUND,
    });
  });
});
