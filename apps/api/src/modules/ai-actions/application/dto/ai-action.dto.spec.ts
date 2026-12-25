import { describe, expect, it } from "vitest";
import { AI_ACTION_STATUSES } from "@pingo/shared-types";
import {
  AdjustAiActionDTOSchema,
  AI_ACTIONS_PAGE_SIZE,
  ListAiActionsDTOSchema,
} from "./ai-action.dto";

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

  it("takes every status at once", () => {
    expect(
      ListAiActionsDTOSchema.safeParse({
        tab: "history",
        statuses: AI_ACTION_STATUSES,
      }).success,
    ).toBe(true);
  });

  it("takes the chat or the deal the requests are about", () => {
    const dealId = "7b1f0c1e-3f58-4b7e-9c55-0d2c5c3c9a11";
    expect(
      ListAiActionsDTOSchema.parse({
        tab: "pending",
        chatId: "chat-1",
        dealId,
      }),
    ).toMatchObject({ chatId: "chat-1", dealId });
    expect(
      ListAiActionsDTOSchema.safeParse({ tab: "pending", dealId: "x" }).success,
    ).toBe(false);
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

describe("AdjustAiActionDTOSchema", () => {
  it("needs the reason, without the spaces around it", () => {
    expect(
      AdjustAiActionDTOSchema.parse({ reason: "  Ofereça 10%  " }),
    ).toEqual({ reason: "Ofereça 10%" });
  });

  it.each([[{}], [{ reason: "  " }], [{ reason: "x".repeat(501) }]])(
    "refuses %j",
    (body) => {
      expect(AdjustAiActionDTOSchema.safeParse(body).success).toBe(false);
    },
  );
});
