import { boardWorld } from "@modules/pipeline/test/pipeline-world";
import { FindPipelineContactsUseCase } from "./find-pipeline-contacts.use-case";

describe("FindPipelineContactsUseCase", () => {
  it("says which contacts already have a deal in the origin, for its account only", async () => {
    const { deals, pipelineId, base } = await boardWorld();
    deals.addContact({ id: "c2", name: "Bia" });
    await deals.create("a", {
      pipelineId,
      stageId: base.id,
      contactId: "c1",
      tagIds: [],
    });
    const sut = new FindPipelineContactsUseCase(deals);

    expect(
      await sut.execute({
        accountId: "a",
        pipelineId,
        contactIds: ["c1", "c2"],
      }),
    ).toEqual({ contactIds: ["c1"] });
    expect(
      await sut.execute({ accountId: "b", pipelineId, contactIds: ["c1"] }),
    ).toEqual({ contactIds: [] });
  });
});
