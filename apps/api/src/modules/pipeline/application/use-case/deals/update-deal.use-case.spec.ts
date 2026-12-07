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
      description: "<p>Primeira conversa</p>",
    }))!;
    return { ...world, deal, sut: new UpdateDealUseCase(world.deals) };
  };

  it("changes only the fields sent and answers the card", async () => {
    const { sut, deal } = await setup();

    const card = await sut.execute({
      accountId: "a",
      id: deal.id,
      valueCents: 250_000,
    });

    expect(card).toMatchObject({
      id: deal.id,
      valueCents: 250_000,
      description: "<p>Primeira conversa</p>",
      contact: { id: "c1" },
    });
    expect(
      await sut.execute({
        accountId: "a",
        id: deal.id,
        description: "<ul><li>Proposta</li></ul>",
      }),
    ).toMatchObject({
      valueCents: 250_000,
      description: "<ul><li>Proposta</li></ul>",
    });
  });

  it("clears a field sent as null", async () => {
    const { sut, deal, deals } = await setup();

    const card = await sut.execute({
      accountId: "a",
      id: deal.id,
      valueCents: null,
      description: null,
    });

    expect(card).toMatchObject({ valueCents: null, description: null });
    const saved = await deals.findById("a", deal.id);
    expect(saved?.valueCents).toBeNull();
    expect(saved?.description).toBeNull();
  });

  it("refuses a deal of another account, or one that is gone, untouched", async () => {
    const { sut, deal, deals } = await setup();

    await expect(
      sut.execute({ accountId: "b", id: deal.id, valueCents: 5 }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    await expect(
      sut.execute({ accountId: "a", id: "missing", valueCents: 5 }),
    ).rejects.toMatchObject({ code: ErrorCodes.DEAL_NOT_FOUND });
    expect((await deals.findById("a", deal.id))?.valueCents).toBe(1_000);
  });
});
