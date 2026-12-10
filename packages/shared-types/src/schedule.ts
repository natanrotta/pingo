/** What Pingo holds for later (an e-mail campaign, a message of a chat) is
 *  scheduled at least 5 minutes and at most 90 days ahead. */
export const SCHEDULE_WINDOW = { minMinutes: 5, maxDays: 90 } as const;

/** Why a time cannot be a schedule (`details.reason` of the 422s). */
export type ScheduleRefusal = "too_soon" | "too_far";
