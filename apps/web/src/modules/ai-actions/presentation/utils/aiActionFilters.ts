import { dayOf, startOfDay } from "@/shared/utils/dayRange";
import type {
  AiActionListFilter,
  AiActionListTab,
  AiActionStatus,
  AiActionTargetType,
} from "@/modules/ai-actions/domain/entities/AiAction";

export const HISTORY_PERIODS = ["today", "7d", "30d", "all"] as const;
export type HistoryPeriod = (typeof HISTORY_PERIODS)[number];

/** The days a period reaches back, today included. */
const PERIOD_DAYS: Record<Exclude<HistoryPeriod, "all">, number> = {
  today: 1,
  "7d": 7,
  "30d": 30,
};

/** What Histórico can be narrowed to: what waits is in Pendentes. */
export const HISTORY_STATUSES = [
  "executed",
  "refused",
  "failed",
  "expired",
  "cancelled",
  "blocked",
  "handoff_assumed",
  "handoff_closed",
] as const satisfies readonly AiActionStatus[];

export const SEARCH_MAX_LENGTH = 200;

/** What the two lists are narrowed by. The status and the period are only of
 *  Histórico: a request of yesterday must stay in Pendentes. */
export interface AiActionFilters {
  search: string;
  agentId: string | null;
  targetType: AiActionTargetType | null;
  status: AiActionStatus | null;
  period: HistoryPeriod;
}

export const DEFAULT_AI_ACTION_FILTERS: AiActionFilters = {
  search: "",
  agentId: null,
  targetType: null,
  status: null,
  period: "today",
};

/** Something narrows this tab: "Limpar filtros" shows. */
export function hasActiveFilters(
  tab: AiActionListTab,
  filters: AiActionFilters,
): boolean {
  const shared =
    filters.search.trim() !== "" ||
    filters.agentId !== null ||
    filters.targetType !== null;
  if (tab === "pending") return shared;
  return (
    shared ||
    filters.status !== null ||
    filters.period !== DEFAULT_AI_ACTION_FILTERS.period
  );
}

/**
 * A period as instants, with the browser's own midnights: from the first day
 * on and before the day after `today` (`to` is exclusive).
 *
 * @param today `YYYY-MM-DD` in the browser's time zone.
 */
export function periodRange(
  period: HistoryPeriod,
  today: string,
): { from?: string; to?: string } {
  if (period === "all") return {};
  const from = startOfDay(today);
  from.setDate(from.getDate() - (PERIOD_DAYS[period] - 1));
  const to = startOfDay(today);
  to.setDate(to.getDate() + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

/** The filters as the API reads them; what filters nothing is left out. */
export function toListFilter(
  tab: AiActionListTab,
  filters: AiActionFilters,
  today: string = dayOf(new Date()),
): AiActionListFilter {
  const search = filters.search.trim().slice(0, SEARCH_MAX_LENGTH);
  return {
    ...(filters.agentId ? { agentIds: [filters.agentId] } : {}),
    ...(filters.targetType ? { targetTypes: [filters.targetType] } : {}),
    ...(search ? { search } : {}),
    ...(tab === "history" && filters.status
      ? { statuses: [filters.status] }
      : {}),
    ...(tab === "history" ? periodRange(filters.period, today) : {}),
  };
}
