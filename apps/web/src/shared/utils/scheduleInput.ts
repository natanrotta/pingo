import { SCHEDULE_WINDOW } from "@pingo/shared-types";

/** A schedule (a campaign, a message of a chat) is set in São Paulo's time, which keeps UTC−03:00 all
 *  year (no daylight saving since 2019); the API stores the instant. */
export const SCHEDULE_TIME_ZONE = "America/Sao_Paulo";
const OFFSET = "-03:00";
const OFFSET_MS = -3 * 3600_000;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** What the date and time fields hold: `2026-01-12` and `09:00`. */
export interface ScheduleInput {
  date: string;
  time: string;
}

export type ScheduleProblem = "invalid" | "too_soon" | "too_far";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** The instant (ISO, UTC) of a date and time in São Paulo, or `null` when
 *  either is not filled in or not a real date. */
export function toScheduledAt({ date, time }: ScheduleInput): string | null {
  if (!DATE.test(date) || !TIME.test(time)) return null;
  const at = new Date(`${date}T${time}:00${OFFSET}`);
  if (Number.isNaN(at.getTime())) return null;
  // `2026-02-31` rolls over to March: not a date anybody picked.
  if (fromScheduledAt(at.toISOString()).date !== date) return null;
  return at.toISOString();
}

/** The fields of an instant, in São Paulo. */
export function fromScheduledAt(iso: string): ScheduleInput {
  const local = new Date(new Date(iso).getTime() + OFFSET_MS).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

/** Why the fields cannot be a schedule (the API's own window: 5 minutes to
 *  90 days ahead), or `null`. */
export function scheduleProblem(
  input: ScheduleInput,
  now = new Date(),
): ScheduleProblem | null {
  const iso = toScheduledAt(input);
  if (!iso) return "invalid";
  const ahead = new Date(iso).getTime() - now.getTime();
  if (ahead < SCHEDULE_WINDOW.minMinutes * MINUTE_MS) return "too_soon";
  if (ahead > SCHEDULE_WINDOW.maxDays * DAY_MS) return "too_far";
  return null;
}

/** A sensible first suggestion: the next whole hour that is at least an
 *  hour away, in São Paulo. */
export function defaultSchedule(now = new Date()): ScheduleInput {
  const next = new Date(now.getTime() + 2 * 3600_000);
  next.setUTCMinutes(0, 0, 0);
  return fromScheduledAt(next.toISOString());
}

/** "12/01" and "09:00" of an instant, in São Paulo, for "começa em 12/01 às
 *  09:00". */
export function formatSchedule(iso: string): { day: string; time: string } {
  const { date, time } = fromScheduledAt(iso);
  return { day: `${date.slice(8, 10)}/${date.slice(5, 7)}`, time };
}
