import { describe, expect, it } from "vitest";
import { AI_ACTIONS_PAGE_SIZE, ListAiActionsDTOSchema } from "./ai-action.dto";

describe("ListAiActionsDTOSchema", () => {
  it("defaults the page size and drops a blank search", () => {
    const parsed = ListAiActionsDTOSchema.parse({
      tab: "history",
      search: " ",
    });
    expect(parsed.limit).toBe(AI_ACTIONS_PAGE_SIZE);
    expect(parsed.search).toBeUndefined();
  });

  it("accepts the handoff among the kinds", () => {
    const parsed = ListAiActionsDTOSchema.parse({
      tab: "pending",
      kinds: ["handoff", "send_message"],
      statuses: ["handoff_open"],
      from: "2026-12-01T03:00:00.000Z",
      to: "2026-12-02T03:00:00.000Z",
    });
    expect(parsed.kinds).toEqual(["handoff", "send_message"]);
  });

  it.each([
    [{ tab: "other" }],
    [{ tab: "history", kinds: ["nope"] }],
    [{ tab: "history", statuses: ["done"] }],
    [{ tab: "history", from: "2026-12-01" }],
    [{ tab: "history", agentIds: ["x"] }],
    [{ tab: "history", limit: 0 }],
    [{ tab: "history", extra: true }],
  ])("refuses %j", (body) => {
    expect(ListAiActionsDTOSchema.safeParse(body).success).toBe(false);
  });
});
