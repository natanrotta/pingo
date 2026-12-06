import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { ErrorCodes } from "@shared/error/error-codes";
import { DeleteDealUseCase } from "./delete-deal.use-case";

describe("DeleteDealUseCase", () => {
  it("takes the deal out of the origin, and is 404 for another account", async () => {
    const { deals, pipelineId, base } = await boardWorld();
    const sut = new DeleteDealUseCase(deals);
    const deal = (await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    }))!;
    await expect(sut.execute("b", deal.id)).rejects.toMatchObject({
      code: ErrorCodes.DEAL_NOT_FOUND,
    });
    await sut.execute("a", deal.id);
    expect(deals.rows.size).toBe(0);
    expect(deals.contacts.has("c1")).toBe(true);
  });
});
