import { InMemoryLostReasonsRepository } from "@modules/pipeline/test/in-memory-lost-reasons.repository";
import { CreateLostReasonUseCase } from "./create-lost-reason.use-case";

describe("CreateLostReasonUseCase", () => {
  it("makes a reason, and answers the one with the same label, any case", async () => {
    const reasons = new InMemoryLostReasonsRepository();
    const sut = new CreateLostReasonUseCase(reasons);

    const made = await sut.execute({ accountId: "a", label: "Preço" });
    expect(made).toEqual({
      reason: { id: expect.any(String), label: "Preço" },
      created: true,
    });

    const again = await sut.execute({ accountId: "a", label: "PREÇO" });
    expect(again).toEqual({ reason: made.reason, created: false });
    expect(reasons.rows.size).toBe(1);
  });

  it("keeps each account's own, and a deleted one frees its label", async () => {
    const reasons = new InMemoryLostReasonsRepository();
    const sut = new CreateLostReasonUseCase(reasons);
    const gone = reasons.seed({ label: "Prazo", deletedAt: new Date() });

    const mine = await sut.execute({ accountId: "a", label: "Prazo" });
    expect(mine.created).toBe(true);
    expect(mine.reason.id).not.toBe(gone.id);
    const theirs = await sut.execute({ accountId: "b", label: "Prazo" });
    expect(theirs.created).toBe(true);
    expect(theirs.reason.id).not.toBe(mine.reason.id);
  });
});
