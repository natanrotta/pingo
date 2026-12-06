import { describe, expect, it } from "vitest";
import type { DealCard } from "@/modules/pipeline/domain/entities/Pipeline";
import {
  contactLineOf,
  daysInStage,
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
  contact: { id: "c1", name: "Ana", email: null, phone: null },
  contactTags: [],
  dealTags: [],
  createdAt: "2026-12-01T12:00:00.000Z",
  ...overrides,
});

describe("deal card", () => {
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
      contactLineOf(deal({ contact: { id: "c1", name: "Ana", email: "ana@x.com", phone: "+5548991023381" } })),
    ).toBe("ana@x.com");
    expect(
      contactLineOf(deal({ contact: { id: "c1", name: "Ana", email: null, phone: "+5548991023381" } })),
    ).toMatch(/99102/);
    expect(contactLineOf(deal())).toBeNull();
  });
});
