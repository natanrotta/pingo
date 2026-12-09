import type { ScheduledMessage } from "@/modules/conversations/domain/entities/ScheduledMessage";

/** After its time, a message is settled within moments: the list is read
 *  again this much later. */
export const SETTLE_DELAY_MS = 4000;

/** How the strip above the composer sums the chat's scheduled messages up. */
export interface ScheduledSummary {
  /** Still waiting for their time, the earliest first. */
  waiting: ScheduledMessage[];
  failed: ScheduledMessage[];
  /** The next one to go; `null` when none waits. */
  next: ScheduledMessage | null;
}

export function summarizeScheduled(
  items: readonly ScheduledMessage[],
): ScheduledSummary {
  const waiting = items.filter(({ status }) => status === "SCHEDULED");
  const failed = items.filter(({ status }) => status === "FAILED");
  return { waiting, failed, next: waiting[0] ?? null };
}

/**
 * In how long the list must be read again because a message's time comes:
 * shortly after the next time ahead. `0`: one is already past its time and
 * not settled yet. `null`: nothing waits.
 */
export function nextSettleDelay(
  items: readonly ScheduledMessage[],
  now: number,
): number | null {
  const times = items
    .filter(({ status }) => status === "SCHEDULED")
    .map(({ scheduledAt }) => new Date(scheduledAt).getTime());
  if (times.length === 0) return null;
  if (times.some((time) => time + SETTLE_DELAY_MS <= now)) return 0;
  return Math.min(...times) + SETTLE_DELAY_MS - now;
}
