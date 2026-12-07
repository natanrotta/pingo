import { DEAL_SORTS, DEAL_STATUSES } from "@pingo/shared-types";
import type {
  DealFilter,
  DealSort,
  DealStatus,
} from "@/modules/pipeline/domain/entities/Pipeline";

/** The board's query string: a reload or a shared link keeps the tags, the
 *  status and the order (the search stays out, like the contacts'). */
export const BOARD_PARAMS = { tag: "tag", status: "status", sort: "sort" } as const;

export type StatusFilter = DealStatus | "all";

export interface BoardUrlFilter {
  tagIds: string[];
  status: StatusFilter;
  sort: DealSort;
}

const isStatus = (value: string | null): value is DealStatus =>
  (DEAL_STATUSES as readonly string[]).includes(value ?? "");

const isSort = (value: string | null): value is DealSort =>
  (DEAL_SORTS as readonly string[]).includes(value ?? "");

/** What the URL asks for; anything it does not know is left out. */
export const readBoardFilter = (params: URLSearchParams): BoardUrlFilter => {
  const status = params.get(BOARD_PARAMS.status);
  const sort = params.get(BOARD_PARAMS.sort);
  return {
    tagIds: [...new Set(params.getAll(BOARD_PARAMS.tag))],
    status: isStatus(status) ? status : "all",
    sort: isSort(sort) ? sort : "manual",
  };
};

/** What the API is asked: only the parts that filter. */
export const dealFilterOf = (
  search: string,
  { tagIds, status }: Pick<BoardUrlFilter, "tagIds" | "status">,
): DealFilter => {
  const term = search.trim();
  return {
    ...(term ? { search: term } : {}),
    ...(tagIds.length > 0 ? { tagIds } : {}),
    ...(status !== "all" ? { statuses: [status] } : {}),
  };
};

export const isBoardFiltered = (filter: DealFilter): boolean =>
  Boolean(filter.search || filter.tagIds?.length || filter.statuses?.length);
