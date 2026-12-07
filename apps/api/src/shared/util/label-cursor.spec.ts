import { decodeLabelCursor, encodeLabelCursor } from "./label-cursor";

const ID = "0b6f6b8e-6a4e-4b8c-9a55-1d7c2e6f0a11";
const encode = (value: unknown): string =>
  Buffer.from(JSON.stringify(value), "utf8").toString("base64url");

describe("label cursor", () => {
  it("goes and comes back, whatever the label holds", () => {
    for (const label of ["Preço", "a_b.c", '100% "x"', "日本"]) {
      const position = { label, id: ID };
      expect(decodeLabelCursor(encodeLabelCursor(position))).toEqual(position);
    }
  });

  it.each([
    "",
    "not base64!",
    Buffer.from("nope").toString("base64url"),
    encode({ label: "a", id: ID }),
    encode(["a"]),
    encode(["a", ID, "x"]),
    encode(["", ID]),
    encode(["x".repeat(201), ID]),
    encode([1, ID]),
    encode(["a", "a b"]),
    encode(["a", "x".repeat(65)]),
  ])("refuses %j as a bad request", (value) => {
    expect(() => decodeLabelCursor(value)).toThrow(
      expect.objectContaining({ statusCode: 400 }),
    );
  });
});
