import { userOrigin } from "@modules/ai-actions/domain/value-object/actor";
import { fakeCrmEventRecorder } from "@modules/pipeline/test/fake-crm-event-recorder";
import { makePipelineStage } from "@modules/pipeline/test/pipeline.factory";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { MoveDealUseCase } from "./move-deal.use-case";

const origin = userOrigin("u-1");

const setup = async () => {
  const world = await boardWorld();
  const recorder = fakeCrmEventRecorder();
  const { deals, stages, pipelineId, base } = world;
  const [, proposal] = (await stages.save("a", pipelineId, [
    { name: "Proposta", color: "blue" },
  ]))!;
  const create = async () =>
    (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
  // Created on top of each other: c, b, a from the top.
  const a = await create();
  const b = await create();
  const c = await create();
  const column = async (stageId: string) =>
    (await deals.listByStage("a", stageId)).map((deal) => deal.id);
  return {
    ...world,
    proposal: proposal!,
    a,
    b,
    c,
    column,
    recorder,
    sut: new MoveDealUseCase(deals, stages, recorder.history),
  };
};

describe("MoveDealUseCase", () => {
  it("puts the card after the one above it, as the column is now", async () => {
    const { sut, base, a, b, c, column } = await setup();
    const moved = await sut.execute({
      origin,
      accountId: "a",
      id: c.id,
      stageId: base.id,
      beforeId: a.id,
    });
    expect(moved.stageId).toBe(base.id);
    expect(await column(base.id)).toEqual([b.id, a.id, c.id]);

    await sut.execute({
      origin,
      accountId: "a",
      id: a.id,
      stageId: base.id,
      afterId: b.id,
    });
    expect(await column(base.id)).toEqual([a.id, b.id, c.id]);
  });

  it("goes to the top of another stage, restarting its time there", async () => {
    const { sut, base, proposal, a, b, column } = await setup();
    await sut.execute({
      origin,
      accountId: "a",
      id: a.id,
      stageId: proposal.id,
    });
    const moved = await sut.execute({
      origin,
      accountId: "a",
      id: b.id,
      stageId: proposal.id,
    });
    expect(await column(proposal.id)).toEqual([b.id, a.id]);
    expect(new Date(moved.stageEnteredAt).getTime()).toBeGreaterThanOrEqual(
      b.stageEnteredAt.getTime(),
    );
    expect(await column(base.id)).toHaveLength(1);
  });

  it("takes the top when the card it was dropped by left the stage", async () => {
    const { sut, base, proposal, a, b, c, column } = await setup();
    await sut.execute({
      origin,
      accountId: "a",
      id: a.id,
      stageId: proposal.id,
    });
    await sut.execute({
      origin,
      accountId: "a",
      id: c.id,
      stageId: base.id,
      beforeId: a.id,
    });
    expect(await column(base.id)).toEqual([c.id, b.id]);
  });

  it("refuses an open deal into Concluído, and opens a closed one dragged out", async () => {
    const { sut, deals, done, proposal, a } = await setup();
    await expect(
      sut.execute({ origin, accountId: "a", id: a.id, stageId: done.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_STATUS_STAGE_MISMATCH });

    await deals.changeStatus(
      "a",
      a.id,
      { status: "LOST", lostReason: "Preço" },
      new Date(),
    );
    const opened = await sut.execute({
      origin,
      accountId: "a",
      id: a.id,
      stageId: proposal.id,
    });
    expect(opened).toMatchObject({
      status: "OPEN",
      lostReason: null,
      closedAt: null,
    });
  });

  it("is 404 for a stage of another pipeline, and for another account's deal", async () => {
    const { sut, a } = await setup();
    const foreign = makePipelineStage({
      id: "00000000-0000-4000-8000-000000000099",
    });
    await expect(
      sut.execute({ origin, accountId: "a", id: a.id, stageId: foreign.id }),
    ).rejects.toMatchObject({ code: ErrorCodes.PIPELINE_STAGE_NOT_FOUND });
    await expect(
      sut.execute({ origin, accountId: "b", id: a.id, stageId: a.stageId }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
  });

  it("records the stage it left and the one it went to, by name, and nothing for a new order", async () => {
    const { sut, base, proposal, a, b, recorder } = await setup();
    await sut.execute({
      origin,
      accountId: "a",
      id: a.id,
      stageId: base.id,
      beforeId: b.id,
    });
    expect(recorder.jobs()).toEqual([]);

    await sut.execute({
      origin,
      accountId: "a",
      id: a.id,
      stageId: proposal.id,
    });
    expect(recorder.jobs()).toEqual([
      expect.objectContaining({
        dealId: a.id,
        contactId: "c1",
        type: "stage_moved",
        actorUserId: "u-1",
        source: "dashboard",
        payload: {
          fromStageId: base.id,
          fromStageName: base.name,
          toStageId: proposal.id,
          toStageName: "Proposta",
        },
      }),
    ]);
  });

  it("records a closed deal dragged out of Concluído as opened again", async () => {
    const { sut, deals, proposal, a, recorder } = await setup();
    await deals.changeStatus(
      "a",
      a.id,
      { status: "WON", lostReason: null },
      new Date(),
    );
    await sut.execute({
      origin,
      accountId: "a",
      id: a.id,
      stageId: proposal.id,
    });
    expect(recorder.jobs()).toEqual([
      expect.objectContaining({
        type: "reopened",
        payload: { stageId: proposal.id, stageName: "Proposta" },
      }),
    ]);
  });

  it("renumbers the stage when a key gets too long, keeping the order", async () => {
    const { sut, deals, base, column } = await setup();
    let longest = 0;
    // The third card always goes right after the first: the gap narrows and
    // the keys grow until the stage is renumbered.
    for (let i = 0; i < 500; i++) {
      const [first, , third] = await column(base.id);
      await sut.execute({
        origin,
        accountId: "a",
        id: third!,
        stageId: base.id,
        beforeId: first!,
      });
      const ids = await column(base.id);
      expect(ids[1]).toBe(third);
      const keys = await Promise.all(
        ids.map(async (id) => (await deals.findById("a", id))!.position),
      );
      longest = Math.max(longest, ...keys.map((key) => key.length));
    }
    expect(longest).toBeGreaterThan(30);
    expect(longest).toBeLessThanOrEqual(64);
  });
});
