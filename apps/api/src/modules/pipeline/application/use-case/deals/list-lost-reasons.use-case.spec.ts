import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ListLostReasonsUseCase } from "./list-lost-reasons.use-case";

describe("ListLostReasonsUseCase", () => {
  it("suggests the account's latest reasons, each once", async () => {
    const { deals, pipelineId, base } = await boardWorld();
    const sut = new ListLostReasonsUseCase(deals);
    let minute = 0;
    for (const reason of ["Preço", "Prazo", "preço"]) {
      const deal = (await deals.create("a", {
        pipelineId,
        stageId: base.id,
        contactId: "c1",
        tagIds: [],
      }))!;
      await deals.changeStatus(
        "a",
        deal.id,
        { status: "LOST", lostReason: reason },
        new Date(Date.UTC(2026, 0, 1, 0, minute++)),
      );
    }
    expect(await sut.execute("a")).toEqual({ reasons: ["preço", "Prazo"] });
    expect(await sut.execute("b")).toEqual({ reasons: [] });
  });
});
