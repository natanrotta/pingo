import { InMemoryLostReasonsRepository } from "@modules/pipeline/test/in-memory-lost-reasons.repository";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { UpdateDealStatusUseCase } from "./update-deal-status.use-case";

describe("UpdateDealStatusUseCase", () => {
  it("closes into Concluído with the reason's label, and reopens where it was", async () => {
    const { deals, pipelineId, base, done } = await boardWorld();
    const reasons = new InMemoryLostReasonsRepository();
    const price = reasons.seed({ label: "Preço" });
    const sut = new UpdateDealStatusUseCase(deals, reasons);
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
      lostReasonId: price.id,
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

  it("refuses a reason that is not a live one of the account, changing nothing", async () => {
    const { deals, pipelineId, base } = await boardWorld();
    const reasons = new InMemoryLostReasonsRepository();
    const sut = new UpdateDealStatusUseCase(deals, reasons);
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    for (const reason of [
      reasons.seed({ accountId: "b" }),
      reasons.seed({ deletedAt: new Date() }),
    ]) {
      await expect(
        sut.execute({
          accountId: "a",
          id: deal.id,
          status: "LOST",
          lostReasonId: reason.id,
        }),
      ).rejects.toMatchObject({ statusCode: 404 });
    }
    expect((await deals.findById("a", deal.id))?.status).toBe("OPEN");
  });

  it("loses with no reason, and ignores one when won", async () => {
    const { deals, pipelineId, base } = await boardWorld();
    const reasons = new InMemoryLostReasonsRepository();
    const price = reasons.seed({ label: "Preço" });
    const sut = new UpdateDealStatusUseCase(deals, reasons);
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    expect(
      await sut.execute({ accountId: "a", id: deal.id, status: "LOST" }),
    ).toMatchObject({ status: "LOST", lostReason: null });
    expect(
      await sut.execute({
        accountId: "a",
        id: deal.id,
        status: "WON",
        lostReasonId: price.id,
      }),
    ).toMatchObject({ status: "WON", lostReason: null });
  });

  it("is 404 for another account's deal", async () => {
    const { deals, pipelineId, base } = await boardWorld();
    const sut = new UpdateDealStatusUseCase(
      deals,
      new InMemoryLostReasonsRepository(),
    );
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
