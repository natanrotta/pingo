import { ContextGetArgsSchema } from "./mcp-context-tool.dto";

describe("ContextGetArgsSchema", () => {
  it("takes one deal, one contact or one chat, and nothing else", () => {
    for (const args of [{ dealId: "d1" }, { contactId: "c1" }, { chatId: "h" }])
      expect(ContextGetArgsSchema.parse(args)).toEqual(args);
    for (const args of [
      {},
      { dealId: "d1", contactId: "c1" },
      { chatId: " " },
      { chatId: "h", limit: 3 },
    ])
      expect(ContextGetArgsSchema.safeParse(args).success).toBe(false);
  });
});
