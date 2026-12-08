import { describe, expect, it } from "vitest";
import type { DealCard } from "@/modules/pipeline/domain/entities/Pipeline";
import {
  avatarColorOf,
  contactLineOf,
  daysInStage,
  stageAge,
  stageAgeTone,
  visibleTags,
} from "./dealCard";

const tag = (id: string) => ({ id, label: id, color: "blue" as const });

const deal = (overrides: Partial<DealCard> = {}): DealCard => ({
  id: "d1",
  pipelineId: "p1",
  stageId: "s1",
  status: "OPEN",
  stageEnteredAt: "2026-12-01T12:00:00.000Z",
  lostReason: null,
  closedAt: null,
  valueCents: null,
  description: null,
  contact: { id: "c1", name: "Ana", email: null, phone: null, avatarRef: "avatar-01" },
  contactTags: [],
  dealTags: [],
  assignee: null,
  createdAt: "2026-12-01T12:00:00.000Z",
  ...overrides,
});

describe("deal card", () => {
  it("writes the time in the stage in hours, then days, then weeks", () => {
    const now = Date.parse("2026-12-30T12:00:00.000Z");
    expect(stageAge("2026-12-30T11:30:00.000Z", now)).toEqual({ unit: "now", count: 0 });
    expect(stageAge("2026-12-30T09:00:00.000Z", now)).toEqual({ unit: "hours", count: 3 });
    expect(stageAge("2026-12-29T12:00:00.000Z", now)).toEqual({ unit: "days", count: 1 });
    expect(stageAge("2026-12-17T12:00:00.000Z", now)).toEqual({ unit: "days", count: 13 });
    expect(stageAge("2026-12-16T12:00:00.000Z", now)).toEqual({ unit: "weeks", count: 2 });
    expect(stageAge("2027-01-01T12:00:00.000Z", now)).toEqual({ unit: "now", count: 0 });
  });

  it("gives a name the same color every time, never gray", () => {
    expect(avatarColorOf("Ana Souza")).toBe(avatarColorOf("Ana Souza"));
    const colors = ["Ana", "Bruno", "Carla", "Diego", "Eva", "Fabio", "Gil"].map(avatarColorOf);
    expect(colors).not.toContain("gray");
    expect(new Set(colors).size).toBeGreaterThan(1);
  });

  it("counts whole days in the stage, and colors them from 3 and from 7", () => {
    const now = Date.parse("2026-12-04T11:00:00.000Z");
    expect(daysInStage("2026-12-01T12:00:00.000Z", now)).toBe(2);
    expect(daysInStage("2026-12-05T12:00:00.000Z", now)).toBe(0);
    expect([0, 2, 3, 6, 7, 30].map(stageAgeTone)).toEqual([
      "neutral",
      "neutral",
      "accent",
      "accent",
      "danger",
      "danger",
    ]);
  });

  it("shows two tags of the contact and the deal, each once, and how many more", () => {
    const card = deal({
      contactTags: [tag("a"), tag("b")],
      dealTags: [tag("b"), tag("c"), tag("d")],
    });
    expect(visibleTags(card)).toEqual({ shown: [tag("a"), tag("b")], hidden: 2 });
    expect(visibleTags(deal())).toEqual({ shown: [], hidden: 0 });
  });

  it("puts the e-mail under the name, or else the phone", () => {
    expect(
      contactLineOf(deal({ contact: { id: "c1", name: "Ana", email: "ana@x.com", phone: "+5548991023381", avatarRef: "avatar-01" } })),
    ).toBe("ana@x.com");
    expect(
      contactLineOf(deal({ contact: { id: "c1", name: "Ana", email: null, phone: "+5548991023381", avatarRef: "avatar-01" } })),
    ).toMatch(/99102/);
    expect(contactLineOf(deal())).toBeNull();
  });
});
