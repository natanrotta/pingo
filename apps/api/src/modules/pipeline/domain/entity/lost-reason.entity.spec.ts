import { LostReason } from "./lost-reason.entity";

describe("LostReason", () => {
  it("shows its id and label, never its account", () => {
    const reason = new LostReason({ id: "r1", accountId: "a", label: "Preço" });
    expect(reason.label).toBe("Preço");
    expect(reason.toJSON()).toEqual({ id: "r1", label: "Preço" });
  });
});
