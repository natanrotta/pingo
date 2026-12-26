import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import {
  AnnounceStalledDealsUseCase,
  STALLED_ALONE_MAX,
  STALLED_PAGE,
} from "./announce-stalled-deals.use-case";

const DAY = 86_400_000;

describe("AnnounceStalledDealsUseCase", () => {
  const setup = async () => {
    const world = await boardWorld();
    const { deals, pipelineId, base } = world;
    const recorder = fakeDealHistory();
    const sut = new AnnounceStalledDealsUseCase(deals, recorder.history);
    const create = async () =>
      (await deals.create("a", {
        pipelineId,
        stageId: base.id,
        contactId: "c1",
        tagIds: [],
      }))!;
    const inDays = (days: number) => new Date(Date.now() + days * DAY + 1000);
    return { ...world, recorder, sut, create, inDays };
  };

  it("tells once of a deal that stayed as long as its pipeline says", async () => {
    const { sut, create, pipelines, pipelineId, base, recorder, inDays } =
      await setup();
    await pipelines.setStalledDays("a", pipelineId, 3);
    const deal = await create();

    expect(await sut.execute(inDays(2))).toEqual({ told: 0 });
    expect(await sut.execute(inDays(3))).toEqual({ told: 1 });
    expect(await sut.execute(inDays(4))).toEqual({ told: 0 });
    expect(recorder.events).toEqual([
      expect.objectContaining({
        accountId: "a",
        type: "deal.stalled",
        dealId: deal.id,
        contactId: "c1",
        origin: { actor: null, source: "system" },
        payload: {
          stageId: base.id,
          stageName: base.name,
          stageEnteredAt: deal.stageEnteredAt.toISOString(),
          stalledDays: 3,
        },
      }),
    ]);
  });

  it("tells nothing in a pipeline with no days, nor of a closed deal", async () => {
    const { sut, create, deals, pipelines, pipelineId, recorder, inDays } =
      await setup();
    const deal = await create();
    expect(await sut.execute(inDays(400))).toEqual({ told: 0 });
    await pipelines.setStalledDays("a", pipelineId, 1);
    await deals.changeStatus(
      "a",
      deal.id,
      { status: "WON", lostReason: null },
      new Date(),
    );
    expect(await sut.execute(inDays(400))).toEqual({ told: 0 });
    expect(recorder.events).toEqual([]);
  });

  it("tells many of one pipeline as one mass operation, a few each on its own", async () => {
    const { sut, create, pipelines, pipelineId, recorder, inDays } =
      await setup();
    await pipelines.setStalledDays("a", pipelineId, 1);
    for (let i = 0; i < STALLED_ALONE_MAX; i++) await create();
    await sut.execute(inDays(1));
    expect(recorder.events).toHaveLength(STALLED_ALONE_MAX);
    expect(recorder.events.every(({ origin }) => !origin.batchId)).toBe(true);

    recorder.events.length = 0;
    for (let i = 0; i <= STALLED_ALONE_MAX; i++) await create();
    await sut.execute(inDays(1));
    const batches = new Set(
      recorder.events.map(({ origin }) => origin.batchId),
    );
    expect(recorder.events).toHaveLength(STALLED_ALONE_MAX + 1);
    expect(batches.size).toBe(1);
    expect([...batches][0]).toBeTruthy();
  });

  it("goes on while a page comes full, and tells it as one operation", async () => {
    const deals = { markStalledInternal: vi.fn() };
    const { history, events } = fakeDealHistory();
    const { create } = await setup();
    const deal = await create();
    const late = {
      accountId: "a",
      deal,
      stageId: "s",
      stageName: "Base",
      stageEnteredAt: new Date(),
      stalledDays: 1,
    };
    deals.markStalledInternal
      .mockResolvedValueOnce(Array(STALLED_PAGE).fill(late))
      .mockResolvedValueOnce([late]);
    const sut = new AnnounceStalledDealsUseCase(deals as never, history);
    expect(await sut.execute()).toEqual({ told: STALLED_PAGE + 1 });
    expect(deals.markStalledInternal).toHaveBeenCalledTimes(2);
    expect(new Set(events.map(({ origin }) => origin.batchId)).size).toBe(1);
    expect(events.at(-1)?.origin.batchId).toBeTruthy();
  });
});
