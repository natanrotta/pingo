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
  if (
    work.status === "queued" &&
    work.attempts > 0 &&
    new Date(work.dueAt).getTime() > now
  ) {
    return { key: "agent.queue.when.check", params: at(work.dueAt) };
  }
  return new Date(work.dueAt).getTime() > now
    ? { key: "agent.queue.when.goes", params: at(work.dueAt) }
    : { key: "agent.queue.when.waits" };
}
