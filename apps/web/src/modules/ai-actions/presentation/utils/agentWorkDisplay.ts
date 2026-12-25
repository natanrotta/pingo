import type { StatusTone } from "@/shared/components/ui/StatusBadge";
import { formatDateTime } from "@/shared/utils/date";
import type {
  AgentWork,
  AgentWorkStatus,
} from "@/modules/ai-actions/domain/entities/Agent";

export const WORK_TONES: Record<AgentWorkStatus, StatusTone> = {
  gathering: "info",
  held: "warning",
  queued: "scheduled",
  delivered: "info",
  done: "success",
  no_answer: "warning",
  failed: "error",
  discarded: "neutral",
};

/** The types of what happened, each once and in order, and how many events
 *  there are past the ones the list brings. */
export function workEvents({
  events,
  eventTypes,
  eventCount,
}: Pick<AgentWork, "events" | "eventTypes" | "eventCount">): {
  types: AgentWork["eventTypes"];
  more: number;
} {
  return {
    types: eventTypes,
    // With none left to list (the messages of a month ago), only the types.
    more: events.length > 0 ? eventCount - events.length : 0,
  };
}

/** The moment that matters now: when it goes, went or ended. */
export function workMoment(
  work: AgentWork,
  now = Date.now(),
): { key: string; params?: { date: string } } {
  const at = (moment: string) => ({ date: formatDateTime(moment) });
  if (work.finishedAt) {
    return { key: "agent.queue.when.ended", params: at(work.finishedAt) };
  }
  if (work.status === "delivered" || work.status === "no_answer") {
    return {
      key: "agent.queue.when.given",
      params: at(work.deliveredAt ?? work.createdAt),
    };
  }
  return new Date(work.dueAt).getTime() > now
    ? { key: "agent.queue.when.goes", params: at(work.dueAt) }
    : { key: "agent.queue.when.waits" };
}
