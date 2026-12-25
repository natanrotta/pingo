import { InMemoryDealNotesRepository } from "@modules/pipeline/test/in-memory-deal-notes.repository";
import { ListDealNotesUseCase } from "./list-deal-notes.use-case";

describe("ListDealNotesUseCase", () => {
  it("lists the last notes of the deals, of the account only", async () => {
    const notes = new InMemoryDealNotesRepository();
    for (const text of ["um", "dois", "três"])
      await notes.create("a", { dealId: "d1", author: null, text });
    await notes.create("a", { dealId: "d2", author: null, text: "outro" });
    const sut = new ListDealNotesUseCase(notes);
    const read = async (accountId: string, dealIds = ["d1"]) =>
      (await sut.execute({ accountId, dealIds, limit: 2 })).map(
        ({ text }) => text,
      );
    expect(await read("a")).toEqual(["três", "dois"]);
    expect(await read("a", ["d1", "d2"])).toEqual(["outro", "três"]);
    expect(await read("b")).toEqual([]);
  });
});
