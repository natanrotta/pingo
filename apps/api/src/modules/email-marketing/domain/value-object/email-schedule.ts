// A campaign's schedule is the window every schedule of Pingo has.
export { scheduleRefusal } from "@shared/util/schedule-window";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** 00:00 UTC of `now`'s day: MillionSend's quota is counted per UTC day. */
export function utcDayStart(now: Date): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

/** The next 00:00 UTC, when the quota starts again (21:00 in Brasília). */
export function nextUtcDay(now: Date): Date {
  return new Date(utcDayStart(now).getTime() + DAY_MS);
}
