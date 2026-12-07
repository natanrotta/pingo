import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { GetDealUseCase } from "./get-deal.use-case";

describe("GetDealUseCase", () => {
  it("reads a deal as a card, and is 404 for another account", async () => {
    const { deals, pipelineId, base } = await boardWorld();
    const sut = new GetDealUseCase(deals);
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    expect(await sut.execute("a", deal.id)).toMatchObject({
      id: deal.id,
      contact: { name: "Ana" },
    });
    await expect(sut.execute("b", deal.id)).rejects.toMatchObject({
      statusCode: 404,
      code: ErrorCodes.DEAL_NOT_FOUND,
    });
  });
});
