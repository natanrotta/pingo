import { useCallback, useMemo, useState } from "react";
import { useDebounce } from "@/shared/hooks/useDebounce";
import {
  type AiActionFilters,
  DEFAULT_AI_ACTION_FILTERS,
} from "@/modules/ai-actions/presentation/utils/aiActionFilters";

const SEARCH_DEBOUNCE_MS = 300;

/**
 * The filters of Pendentes and Histórico, kept while the tab changes.
 * `filters` is what the bar shows; `applied` is what the lists ask for, with
 * the search held back until the typing stops.
 */
export function useAiActionFilters() {
  const [filters, setFilters] = useState<AiActionFilters>(
    DEFAULT_AI_ACTION_FILTERS,
  );
  const typed = filters.search.trim();
  const settled = useDebounce(typed, SEARCH_DEBOUNCE_MS);
  // A cleared search applies at once.
  const search = typed ? settled : "";
  const applied = useMemo(() => ({ ...filters, search }), [filters, search]);

  const change = useCallback(
    (patch: Partial<AiActionFilters>) =>
      setFilters((current) => ({ ...current, ...patch })),
    [],
  );
  const clear = useCallback(() => setFilters(DEFAULT_AI_ACTION_FILTERS), []);
  /** Everything an agent did, whenever. */
  const showAgent = useCallback(
    (agentId: string) =>
      setFilters({ ...DEFAULT_AI_ACTION_FILTERS, agentId, period: "all" }),
    [],
  );

  return { filters, applied, change, clear, showAgent };
}
