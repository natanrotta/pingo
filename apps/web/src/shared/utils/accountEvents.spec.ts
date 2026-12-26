import { describe, expect, it } from "vitest";
import { ACCOUNT_EVENT_TYPES } from "@pingo/shared-types";
import { groupEvents } from "./accountEvents";

describe("groupEvents", () => {
  it("groups every event by what it is about", () => {
    const groups = groupEvents(ACCOUNT_EVENT_TYPES);
    expect(groups.map(({ kind }) => kind)).toEqual([
      "contact",
      "deal",
      "chat",
      "agent",
      "email",
    ]);
    expect(groups.flatMap(({ types }) => types)).toHaveLength(
      ACCOUNT_EVENT_TYPES.length,
    );
    expect(groupEvents(["deal.won"])).toEqual([
      { kind: "deal", types: ["deal.won"] },
    ]);
  });
});
