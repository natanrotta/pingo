import { SYSTEM_ORIGIN } from "@modules/activity/domain/value-object/actor";
import { fakeDealHistory } from "@modules/pipeline/test/fake-deal-history";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { UpdateDealUseCase } from "./update-deal.use-case";

describe("UpdateDealUseCase", () => {
  const setup = async () => {
    const world = await boardWorld();
    const deal = (await world.deals.create("a", {
      pipelineId: world.pipelineId,
      stageId: world.base.id,
      contactId: "c1",
      tagIds: [],
      valueCents: 1_000,
    }))!;
    const recorder = fakeDealHistory();
    const sut = new UpdateDealUseCase(world.deals, recorder.history);
    return { ...world, deal, recorder, sut };
  };

  it("changes the value and returns the card", async () => {
    const { sut, deal } = await setup();

    const card = await sut.execute({
      accountId: "a",
      id: deal.id,
      valueCents: 250_000,
      origin: SYSTEM_ORIGIN,
    });

    expect(card).toMatchObject({
      id: deal.id,
      valueCents: 250_000,
      contact: { id: "c1" },
    });
  });

  it("clears a field sent as null", async () => {
    const { sut, deal, deals } = await setup();

    const card = await sut.execute({
      accountId: "a",
      id: deal.id,
      valueCents: null,
      origin: SYSTEM_ORIGIN,
    });

    expect(card).toMatchObject({ valueCents: null });
    const saved = await deals.findById("a", deal.id);
    expect(saved?.valueCents).toBeNull();
  });

  it("records the value it had and the one it got, only when it changed", async () => {
    const { sut, deal, recorder } = await setup();
    const set = (valueCents: number | null) =>
      sut.execute({
        accountId: "a",
        id: deal.id,
        valueCents,
        origin: SYSTEM_ORIGIN,
      });

    await set(1_000);
    expect(recorder.events).toEqual([]);
    await set(2_000);
    await set(null);
    expect(recorder.events).toEqual([
      expect.objectContaining({
        accountId: "a",
        dealId: deal.id,
        pipelineId: deal.pipelineId,
        contactId: "c1",
        origin: SYSTEM_ORIGIN,
        type: "deal.updated",
        payload: { valueCents: { from: 1_000, to: 2_000 } },
      }),
      expect.objectContaining({
        payload: { valueCents: { from: 2_000, to: null } },
      }),
    ]);
  });

  it("refuses a deal of another account, or one that is gone, untouched", async () => {
    const { sut, deal, deals } = await setup();

    await expect(
      sut.execute({
        accountId: "b",
        id: deal.id,
        valueCents: 5,
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    await expect(
      sut.execute({
        accountId: "a",
        id: "missing",
        valueCents: 5,
        origin: SYSTEM_ORIGIN,
      }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    expect((await deals.findById("a", deal.id))?.valueCents).toBe(1_000);
  });
});
