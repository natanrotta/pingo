import { scheduleRefusal } from "./schedule-window";

describe("scheduleRefusal", () => {
  const now = new Date("2026-01-10T12:00:00.000Z");
  const plus = (ms: number) => new Date(now.getTime() + ms);

  it("takes a time 5 minutes to 90 days ahead, both ends included", () => {
    expect(scheduleRefusal(plus(5 * 60_000), now)).toBeNull();
    expect(scheduleRefusal(plus(90 * 86_400_000), now)).toBeNull();
  });

  it("refuses the past and less than 5 minutes ahead", () => {
    expect(scheduleRefusal(plus(5 * 60_000 - 1), now)).toBe("too_soon");
    expect(scheduleRefusal(plus(-60_000), now)).toBe("too_soon");
  });

  it("refuses more than 90 days ahead", () => {
    expect(scheduleRefusal(plus(90 * 86_400_000 + 1), now)).toBe("too_far");
  });
});
