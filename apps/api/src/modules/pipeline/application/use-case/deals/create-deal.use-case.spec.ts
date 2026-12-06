import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { InMemoryLostReasonsRepository } from "@modules/pipeline/test/in-memory-lost-reasons.repository";
import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { CreateDealUseCase } from "./create-deal.use-case";

describe("CreateDealUseCase", () => {
  const setup = async () => {
    const world = await boardWorld();
    const tags = new InMemoryTagsRepository();
    const vip = tags.seed({ label: "VIP", color: "pink" });
    world.deals.tags.set(vip.id, { id: vip.id, label: "VIP", color: "pink" });
    const reasons = new InMemoryLostReasonsRepository();
    const price = reasons.seed({ label: "Preço" });
    return {
      ...world,
      tags,
      vip,
      reasons,
      price,
      sut: new CreateDealUseCase(world.deals, tags, reasons),
    };
  };

  it("puts the contact in the stage picked, with the deal's tags, as a card", async () => {
    const { sut, pipelineId, base, vip } = await setup();
    const card = await sut.execute({
      accountId: "a",
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "OPEN",
      tagIds: [vip.id],
    });
    expect(card).toMatchObject({
      stageId: base.id,
      status: "OPEN",
      contact: { id: "c1", name: "Ana" },
      dealTags: [{ id: vip.id, label: "VIP" }],
      lostReason: null,
    });
  });

  it("creates it lost in Concluído, with the label of the reason picked", async () => {
    const { sut, pipelineId, base, done, deals, price } = await setup();
    const card = await sut.execute({
      accountId: "a",
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "LOST",
      lostReasonId: price.id,
      tagIds: [],
    });
    expect(card).toMatchObject({
      stageId: done.id,
      status: "LOST",
      lostReason: "Preço",
    });
    expect((await deals.findById("a", card.id))?.reopenStageId).toBe(base.id);
  });

  it("creates it lost with no reason, and ignores one on a won deal", async () => {
    const { sut, pipelineId, base, price } = await setup();
    const input = {
      accountId: "a",
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      tagIds: [],
    };
    expect(await sut.execute({ ...input, status: "LOST" })).toMatchObject({
      status: "LOST",
      lostReason: null,
    });
    expect(
      await sut.execute({ ...input, status: "WON", lostReasonId: price.id }),
    ).toMatchObject({ status: "WON", lostReason: null });
  });

  it("refuses a reason of another account, or a deleted one", async () => {
    const { sut, pipelineId, base, reasons, deals } = await setup();
    const input = {
      accountId: "a",
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "LOST" as const,
      tagIds: [],
    };
    for (const reason of [
      reasons.seed({ accountId: "b", label: "Prazo" }),
      reasons.seed({ label: "Velho", deletedAt: new Date() }),
    ]) {
      await expect(
        sut.execute({ ...input, lostReasonId: reason.id }),
      ).rejects.toMatchObject({ statusCode: 404 });
    }
    expect(deals.rows.size).toBe(0);
  });

  it("refuses another account's tag, origin or contact", async () => {
    const { sut, pipelineId, base, tags, deals } = await setup();
    const foreign = tags.seed({ accountId: "b" });
    const input = {
      accountId: "a",
      pipelineId,
      contactId: "c1",
      stageId: base.id,
      status: "OPEN" as const,
      tagIds: [foreign.id],
    };
    await expect(sut.execute(input)).rejects.toMatchObject({
      code: ErrorCodes.TAG_NOT_FOUND,
    });
    await expect(
      sut.execute({ ...input, tagIds: [], accountId: "b" }),
    ).rejects.toMatchObject({
      code: ErrorCodes.PIPELINE_NOT_FOUND,
    });
    deals.addContact({ id: "c9", accountId: "b" });
    await expect(
      sut.execute({ ...input, tagIds: [], contactId: "c9" }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CONTACT_NOT_FOUND,
    });
    expect(deals.rows.size).toBe(0);
  });
});
