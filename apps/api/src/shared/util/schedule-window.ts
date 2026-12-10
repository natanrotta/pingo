import { SCHEDULE_WINDOW, type ScheduleRefusal } from "@pingo/shared-types";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Why a time cannot be a schedule, or `null` when it can: at least 5 minutes
 *  and at most 90 days after `now`. */
export function scheduleRefusal(at: Date, now: Date): ScheduleRefusal | null {
  const ahead = at.getTime() - now.getTime();
  if (ahead < SCHEDULE_WINDOW.minMinutes * MINUTE_MS) return "too_soon";
  if (ahead > SCHEDULE_WINDOW.maxDays * DAY_MS) return "too_far";
  return null;
}
