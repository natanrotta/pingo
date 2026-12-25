import { DealNote } from "./deal-note.entity";

describe("DealNote", () => {
  it("is what was written, by whom and when", () => {
    const author = { type: "agent", id: "g1", name: "SDR", color: 3 } as const;
    const note = new DealNote({
      id: "n1",
      dealId: "d1",
      text: "Quer proposta",
      author,
      createdAt: new Date("2026-12-25T12:00:00Z"),
    });
    expect([note.id, note.text]).toEqual(["n1", "Quer proposta"]);
    expect(note.toJSON()).toEqual({
      id: "n1",
      dealId: "d1",
      text: "Quer proposta",
      author,
      createdAt: "2026-12-25T12:00:00.000Z",
    });
  });
});
