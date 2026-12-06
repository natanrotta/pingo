import { InMemoryTagsRepository } from "@modules/contacts/test/in-memory-tags.repository";
import { ListTagPageUseCase } from "./list-tag-page.use-case";

describe("ListTagPageUseCase", () => {
  const setup = () => {
    const tags = new InMemoryTagsRepository();
    for (const label of ["Lead", "Cliente", "VIP", "Lead frio"]) {
      tags.seed({ label });
    }
    tags.seed({ accountId: "b", label: "Outra" });
    tags.countOf = () => 3;
    return { sut: new ListTagPageUseCase(tags) };
  };

  it("pages the account's tags by label, with their contact counts", async () => {
    const { sut } = setup();
    const first = await sut.execute({ accountId: "a", limit: 3 });
    expect(first.tags.map((tag) => tag.label)).toEqual([
      "Cliente",
      "Lead",
      "Lead frio",
    ]);
    expect(first.tags[0]).toMatchObject({ color: "blue", contactCount: 3 });
    const second = await sut.execute({
      accountId: "a",
      limit: 3,
      cursor: first.nextCursor!,
    });
    expect(second.tags.map((tag) => tag.label)).toEqual(["VIP"]);
    expect(second.nextCursor).toBeNull();
  });

  it("finds a piece of the label, any case", async () => {
    const { sut } = setup();
    const page = await sut.execute({
      accountId: "a",
      search: "LEAD",
      limit: 20,
    });
    expect(page.tags.map((tag) => tag.label)).toEqual(["Lead", "Lead frio"]);
  });

  it("refuses a cursor it did not make", async () => {
    const { sut } = setup();
    await expect(
      sut.execute({ accountId: "a", cursor: "x!", limit: 20 }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
