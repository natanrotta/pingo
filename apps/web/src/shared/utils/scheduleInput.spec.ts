import { describe, expect, it } from "vitest";
import {
  defaultSchedule,
  formatSchedule,
  fromScheduledAt,
  scheduleProblem,
  toScheduledAt,
} from "./scheduleInput";

const NOW = new Date("2026-01-10T12:00:00Z"); // 09:00 in São Paulo

describe("scheduleInput", () => {
  it("reads the fields as São Paulo's time", () => {
    expect(toScheduledAt({ date: "2026-01-12", time: "09:00" })).toBe(
      "2026-01-12T12:00:00.000Z",
    );
    // 22:30 there is already the next day in UTC.
    expect(toScheduledAt({ date: "2026-01-12", time: "22:30" })).toBe(
      "2026-01-13T01:30:00.000Z",
    );
  });

  it("refuses what is not a date and time", () => {
    expect(toScheduledAt({ date: "", time: "09:00" })).toBeNull();
    expect(toScheduledAt({ date: "2026-01-12", time: "25:00" })).toBeNull();
    expect(toScheduledAt({ date: "2026-02-31", time: "09:00" })).toBeNull();
  });

  it("gives back the fields of an instant", () => {
    expect(fromScheduledAt("2026-01-13T01:30:00.000Z")).toEqual({
      date: "2026-01-12",
      time: "22:30",
    });
  });

  it("keeps the API's window: 5 minutes to 90 days", () => {
    expect(scheduleProblem({ date: "2026-01-10", time: "09:04" }, NOW)).toBe(
      "too_soon",
    );
    expect(
      scheduleProblem({ date: "2026-01-10", time: "09:05" }, NOW),
    ).toBeNull();
    expect(scheduleProblem({ date: "2026-04-10", time: "09:01" }, NOW)).toBe(
      "too_far",
    );
    expect(scheduleProblem({ date: "", time: "" }, NOW)).toBe("invalid");
  });

  it("suggests a whole hour at least an hour away", () => {
    expect(defaultSchedule(new Date("2026-01-10T12:20:00Z"))).toEqual({
      date: "2026-01-10",
      time: "11:00",
    });
    expect(scheduleProblem(defaultSchedule(NOW), NOW)).toBeNull();
  });

  it("formats the day and the time for the list", () => {
    expect(formatSchedule("2026-01-12T12:00:00.000Z")).toEqual({
      day: "12/01",
      time: "09:00",
    });
  });
});
