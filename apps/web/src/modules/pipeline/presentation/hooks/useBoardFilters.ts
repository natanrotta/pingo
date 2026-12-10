import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { DealSort } from "@/modules/pipeline/domain/entities/Pipeline";
import {
  type AssigneeChoice,
  BOARD_PARAMS,
  dealFilterOf,
  readBoardFilter,
  type StatusFilter,
} from "@/modules/pipeline/presentation/utils/boardFilters";
import { useDebounce } from "@/shared/hooks/useDebounce";

const SEARCH_DEBOUNCE_MS = 300;

const isAgentChoice = (choice: AssigneeChoice) =>
  choice !== "all" && choice !== "user" && choice !== "none";

/**
 * What the board shows: the tags, the status, the assignee and the order sit
 * in the URL; the search does not. `filter` is what every column and the
 * counts ask for.
 *
 * @param knownTagIds the account's tags, once known: a tag in the URL that is
 *   gone does not filter.
 * @param knownAgentIds the agents a deal can be with, once known: an agent in
 *   the URL that is not one of them does not filter.
 */
export function useBoardFilters(
  knownTagIds: ReadonlySet<string> | null,
  knownAgentIds: ReadonlySet<string> | null,
) {
  const [params, setParams] = useSearchParams();
  const read = useMemo(() => readBoardFilter(params), [params]);
  const tagIds = useMemo(
    () =>
      knownTagIds
        ? read.tagIds.filter((id) => knownTagIds.has(id))
        : read.tagIds,
    [read.tagIds, knownTagIds],
  );
  const assignee: AssigneeChoice =
    knownAgentIds &&
    isAgentChoice(read.assignee) &&
    !knownAgentIds.has(read.assignee)
      ? "all"
      : read.assignee;
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, SEARCH_DEBOUNCE_MS);

  const update = useCallback(
    (change: (next: URLSearchParams) => void) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          change(next);
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  const toggleTag = useCallback(
    (tagId: string) =>
      update((next) => {
        const ids = next.getAll(BOARD_PARAMS.tag);
        next.delete(BOARD_PARAMS.tag);
        const kept = ids.filter((id) => id !== tagId);
        for (const id of kept.length < ids.length ? kept : [...ids, tagId]) {
          next.append(BOARD_PARAMS.tag, id);
        }
      }),
    [update],
  );
  const clearTags = useCallback(
    () => update((next) => next.delete(BOARD_PARAMS.tag)),
    [update],
  );
  const setStatus = useCallback(
    (status: StatusFilter) =>
      update((next) => {
        if (status === "all") next.delete(BOARD_PARAMS.status);
        else next.set(BOARD_PARAMS.status, status);
      }),
    [update],
  );
  const setAssignee = useCallback(
    (choice: AssigneeChoice) =>
      update((next) => {
        if (choice === "all") next.delete(BOARD_PARAMS.assignee);
        else next.set(BOARD_PARAMS.assignee, choice);
      }),
    [update],
  );
  const setSort = useCallback(
    (sort: DealSort) =>
      update((next) => {
        if (sort === "manual") next.delete(BOARD_PARAMS.sort);
        else next.set(BOARD_PARAMS.sort, sort);
      }),
    [update],
  );

  const filter = useMemo(
    () =>
      dealFilterOf(debouncedSearch, { tagIds, status: read.status, assignee }),
    [debouncedSearch, tagIds, read.status, assignee],
  );

  return {
    search,
    setSearch,
    tagIds,
    toggleTag,
    clearTags,
    status: read.status,
    setStatus,
    assignee,
    setAssignee,
    sort: read.sort,
    setSort,
    filter,
  };
}
