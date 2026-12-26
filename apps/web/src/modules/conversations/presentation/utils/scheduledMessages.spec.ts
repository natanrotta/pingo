import { describe, expect, it } from "vitest";
import type { ScheduledMessage } from "@/modules/conversations/domain/entities/ScheduledMessage";
import {
  nextSettleDelay,
  SETTLE_DELAY_MS,
  summarizeScheduled,
} from "./scheduledMessages";

const NOW = Date.parse("2026-12-12T12:00:00.000Z");
const make = (overrides: Partial<ScheduledMessage> = {}): ScheduledMessage => ({
  id: "s1",
  chatId: "c1",
  deviceId: "d1",
  author: { type: "user", id: "u1", name: "Bia" },
  cancelOnReply: false,
  body: "Bom dia!",
  scheduledAt: "2026-12-12T13:00:00.000Z",
  status: "SCHEDULED",
  messageId: null,
  error: null,
  createdAt: "2026-12-12T10:00:00.000Z",
  ...overrides,
});
const failed = make({
  id: "f1",
  status: "FAILED",
  scheduledAt: "2026-12-12T09:00:00.000Z",
  error: { code: "WINDOW_CLOSED", message: "A janela fechou" },
});

describe("summarizeScheduled", () => {
  it("splits what waits from what failed, and names the next to go", () => {
    const first = make({ id: "a" });
    const second = make({ id: "b", scheduledAt: "2026-12-13T13:00:00.000Z" });
    expect(summarizeScheduled([failed, first, second])).toEqual({
      waiting: [first, second],
      failed: [failed],
      next: first,
    });
  });

  it("has no next when nothing waits", () => {
    expect(summarizeScheduled([failed]).next).toBeNull();
    expect(summarizeScheduled([])).toEqual({
      waiting: [],
      failed: [],
      next: null,
    });
  });
});

describe("nextSettleDelay", () => {
  it("is shortly after the earliest time ahead", () => {
    const later = make({ scheduledAt: "2026-12-12T15:00:00.000Z" });
    expect(nextSettleDelay([later, make()], NOW)).toBe(
      3600_000 + SETTLE_DELAY_MS,
    );
  });

  it("is 0 while one is past its time and not settled", () => {
    const overdue = make({ scheduledAt: "2026-12-12T11:59:00.000Z" });
    expect(nextSettleDelay([overdue, make()], NOW)).toBe(0);
  });

  it("still waits for one whose time has just come", () => {
    const due = make({ scheduledAt: "2026-12-12T11:59:59.000Z" });
    expect(nextSettleDelay([due], NOW)).toBe(SETTLE_DELAY_MS - 1000);
  });

  it("is null when nothing waits: a failed one is not read again by itself", () => {
    expect(nextSettleDelay([failed], NOW)).toBeNull();
    expect(nextSettleDelay([], NOW)).toBeNull();
  });
});
