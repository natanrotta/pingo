import { nextUtcDay, scheduleRefusal, utcDayStart } from "./email-schedule";

describe("email schedule", () => {
  const now = new Date("2026-03-10T12:00:00Z");
  const plus = (ms: number) => new Date(now.getTime() + ms);

  it("takes 5 minutes to 90 days ahead", () => {
    expect(scheduleRefusal(plus(5 * 60_000), now)).toBeNull();
    expect(scheduleRefusal(plus(90 * 86_400_000), now)).toBeNull();
    expect(scheduleRefusal(plus(5 * 60_000 - 1), now)).toBe("too_soon");
    expect(scheduleRefusal(plus(-60_000), now)).toBe("too_soon");
    expect(scheduleRefusal(plus(90 * 86_400_000 + 1), now)).toBe("too_far");
  });

  it("counts the quota by UTC day", () => {
    const late = new Date("2026-03-10T23:59:59Z");
    expect(utcDayStart(late).toISOString()).toBe("2026-03-10T00:00:00.000Z");
    expect(nextUtcDay(late).toISOString()).toBe("2026-03-11T00:00:00.000Z");
  });
});
