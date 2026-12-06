import { InMemoryLostReasonsRepository } from "@modules/pipeline/test/in-memory-lost-reasons.repository";
import { ListLostReasonsUseCase } from "./list-lost-reasons.use-case";

describe("ListLostReasonsUseCase", () => {
  const setup = () => {
    const reasons = new InMemoryLostReasonsRepository();
    for (const label of ["Prazo", "Concorrente", "Preço alto", "Sem retorno"]) {
      reasons.seed({ label });
    }
    reasons.seed({ label: "Apagado", deletedAt: new Date() });
    reasons.seed({ accountId: "b", label: "Outra conta" });
    return { reasons, sut: new ListLostReasonsUseCase(reasons) };
  };

  it("pages the account's live reasons by label, A→Z", async () => {
    const { sut } = setup();
    const first = await sut.execute({ accountId: "a", limit: 2 });
    expect(first.reasons.map((reason) => reason.label)).toEqual([
      "Concorrente",
      "Prazo",
    ]);
    expect(first.nextCursor).toEqual(expect.any(String));

    const second = await sut.execute({
      accountId: "a",
      limit: 2,
      cursor: first.nextCursor!,
    });
    expect(second).toEqual({
      reasons: [
        { id: expect.any(String), label: "Preço alto" },
        { id: expect.any(String), label: "Sem retorno" },
      ],
      nextCursor: null,
    });
  });

  it("finds a piece of the label, any case", async () => {
    const { sut } = setup();
    const page = await sut.execute({ accountId: "a", search: "PR", limit: 20 });
    expect(page.reasons.map((reason) => reason.label)).toEqual([
      "Prazo",
      "Preço alto",
    ]);
    expect(page.nextCursor).toBeNull();
  });

  it("refuses a cursor it did not make", async () => {
    const { sut } = setup();
    await expect(
      sut.execute({ accountId: "a", cursor: "nope!", limit: 20 }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });
});
