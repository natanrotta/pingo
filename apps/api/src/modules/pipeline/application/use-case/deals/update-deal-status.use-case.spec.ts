import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { UpdateDealStatusUseCase } from "./update-deal-status.use-case";

describe("UpdateDealStatusUseCase", () => {
  it("closes into Concluído with the reason, and reopens where it was", async () => {
    const { deals, pipelineId, base, done } = await boardWorld();
    const sut = new UpdateDealStatusUseCase(deals);
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;

    const lost = await sut.execute({
      accountId: "a",
      id: deal.id,
      status: "LOST",
      lostReason: "Preço",
    });
    expect(lost).toMatchObject({
      stageId: done.id,
      status: "LOST",
      lostReason: "Preço",
    });
    expect(lost.closedAt).not.toBeNull();

    const open = await sut.execute({
      accountId: "a",
      id: deal.id,
      status: "OPEN",
    });
    expect(open).toMatchObject({
      stageId: base.id,
      status: "OPEN",
      lostReason: null,
      closedAt: null,
    });
  });

  it("is 404 for another account's deal", async () => {
    const { deals, pipelineId, base } = await boardWorld();
    const sut = new UpdateDealStatusUseCase(deals);
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    await expect(
      sut.execute({ accountId: "b", id: deal.id, status: "WON" }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    expect((await deals.findById("a", deal.id))?.status).toBe("OPEN");
  });
});
