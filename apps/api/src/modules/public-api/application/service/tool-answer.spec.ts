import { plain, untrusted } from "./tool-answer";
import { THIRD_PARTY_NOTICE } from "./untrusted-data.builder";

describe("tool answer", () => {
  it("answers the same in text and as data", () => {
    expect(plain({ status: "done" })).toEqual([
      {
        type: "text",
        text: '{"status":"done"}',
        structured: { data: { status: "done" } },
      },
    ]);
  });

  it("warns about what third parties wrote, in both", () => {
    const [part] = untrusted({ name: "Ana" });
    expect(part).toMatchObject({
      type: "text",
      structured: { notice: THIRD_PARTY_NOTICE, data: { name: "Ana" } },
    });
    expect(part?.type === "text" && part.text).toContain(THIRD_PARTY_NOTICE);
  });

  it("cuts long texts at any depth, and only the long ones", () => {
    const [part] = untrusted(
      { list: [{ a: "x".repeat(11) }, "x".repeat(10)] },
      10,
    );
    expect(part?.type === "text" && part.structured?.data).toEqual({
      list: [{ a: `${"x".repeat(10)}… [truncated]` }, "x".repeat(10)],
    });
  });

  it("answers nothing as null", () => {
    expect(untrusted(undefined)[0]).toMatchObject({
      structured: { data: null },
    });
  });

  it("cuts a long text in both, and leaves out what is undefined", () => {
    const [part] = untrusted({ body: "x".repeat(12), gone: undefined }, 5);
    if (part?.type !== "text") throw new Error("Not a text");
    expect(part.structured?.data).toEqual({ body: "xxxxx… [truncated]" });
    expect(part.text).toContain("xxxxx… [truncated]");
    expect(part.text).not.toContain("x".repeat(6));
  });
});
