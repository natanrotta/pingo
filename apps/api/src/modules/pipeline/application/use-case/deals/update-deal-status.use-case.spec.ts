import { userOrigin } from "@modules/ai-actions/domain/value-object/actor";
import { fakeCrmEventRecorder } from "@modules/pipeline/test/fake-crm-event-recorder";
import { InMemoryLostReasonsRepository } from "@modules/pipeline/test/in-memory-lost-reasons.repository";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { UpdateDealStatusUseCase } from "./update-deal-status.use-case";

const origin = userOrigin("u-1");

describe("UpdateDealStatusUseCase", () => {
  it("closes into Concluído with the reason's label, and reopens where it was", async () => {
    const { deals, stages, pipelineId, base, done } = await boardWorld();
    const reasons = new InMemoryLostReasonsRepository();
    const price = reasons.seed({ label: "Preço" });
    const sut = new UpdateDealStatusUseCase(
      deals,
      reasons,
      stages,
      fakeCrmEventRecorder().history,
    );
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;

    const lost = await sut.execute({
      origin,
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
      origin,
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
    const { deals, stages, pipelineId, base } = await boardWorld();
    const reasons = new InMemoryLostReasonsRepository();
    const sut = new UpdateDealStatusUseCase(
      deals,
      reasons,
      stages,
      fakeCrmEventRecorder().history,
    );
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
          origin,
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
    const { deals, stages, pipelineId, base } = await boardWorld();
    const reasons = new InMemoryLostReasonsRepository();
    const price = reasons.seed({ label: "Preço" });
    const sut = new UpdateDealStatusUseCase(
      deals,
      reasons,
      stages,
      fakeCrmEventRecorder().history,
    );
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    expect(
      await sut.execute({
        origin,
        accountId: "a",
        id: deal.id,
        status: "LOST",
      }),
    ).toMatchObject({ status: "LOST", lostReason: null });
    expect(
      await sut.execute({
        origin,
        accountId: "a",
        id: deal.id,
        status: "WON",
        lostReasonId: price.id,
      }),
    ).toMatchObject({ status: "WON", lostReason: null });
  });

  it("is 404 for another account's deal", async () => {
    const { deals, stages, pipelineId, base } = await boardWorld();
    const sut = new UpdateDealStatusUseCase(
      deals,
      new InMemoryLostReasonsRepository(),
      stages,
      fakeCrmEventRecorder().history,
    );
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    await expect(
      sut.execute({ origin, accountId: "b", id: deal.id, status: "WON" }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    expect((await deals.findById("a", deal.id))?.status).toBe("OPEN");
  });

  it("records lost with the reason of the moment, won, and open again; nothing when the status stays", async () => {
    const { deals, stages, pipelineId, base } = await boardWorld();
    const reasons = new InMemoryLostReasonsRepository();
    const price = reasons.seed({ label: "Preço" });
    const recorder = fakeCrmEventRecorder();
    const sut = new UpdateDealStatusUseCase(
      deals,
      reasons,
      stages,
      recorder.history,
    );
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    const set = (status: "OPEN" | "WON" | "LOST", lostReasonId?: string) =>
      sut.execute({
        origin,
        accountId: "a",
        id: deal.id,
        status,
        lostReasonId,
      });

    await set("OPEN");
    expect(recorder.jobs()).toEqual([]);
    await set("LOST", price.id);
    await set("LOST");
    await set("WON");
    await set("OPEN");

    const jobs = recorder.jobs();
    expect(jobs.map(({ type, payload }) => [type, payload])).toEqual([
      ["lost", { reason: "Preço" }],
      ["won", {}],
      ["reopened", { stageId: base.id, stageName: base.name }],
    ]);
    expect(jobs.every((job) => job.dealId === deal.id)).toBe(true);
    expect(jobs.every((job) => job.actorUserId === "u-1")).toBe(true);
    // One job per event: the second never replaces the first.
    const keys = recorder.calls().map(([, , { key }]) => key);
    expect(new Set(keys).size).toBe(3);
    expect(keys).toEqual(jobs.map((job) => job.id));
  });
});
