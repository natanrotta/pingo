import { EMAIL_SCHEDULE_WINDOW } from "@pingo/shared-types";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Why a time cannot be a campaign's schedule, or `null` when it can: at
 *  least 5 minutes and at most 90 days after `now`. */
export function scheduleRefusal(
  at: Date,
  now: Date,
): "too_soon" | "too_far" | null {
  const ahead = at.getTime() - now.getTime();
  if (ahead < EMAIL_SCHEDULE_WINDOW.minMinutes * MINUTE_MS) return "too_soon";
  if (ahead > EMAIL_SCHEDULE_WINDOW.maxDays * DAY_MS) return "too_far";
  return null;
}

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
