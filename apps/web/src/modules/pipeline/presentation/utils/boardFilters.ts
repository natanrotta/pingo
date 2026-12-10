import { DEAL_SORTS, DEAL_STATUSES } from "@pingo/shared-types";
import type {
  DealAssigneeFilter,
  DealFilter,
  DealSort,
  DealStatus,
} from "@/modules/pipeline/domain/entities/Pipeline";

/** The board's query string: a reload or a shared link keeps the tags, the
 *  status, the assignee and the order (the search stays out, like the
 *  contacts'). */
export const BOARD_PARAMS = {
  tag: "tag",
  status: "status",
  assignee: "assignee",
  sort: "sort",
} as const;

export type StatusFilter = DealStatus | "all";

/** Whose deals show: everyone's (`"all"`), the user's (`"user"`), nobody's
 *  (`"none"`), or one agent's (its id). */
export type AssigneeChoice = string;

export interface BoardUrlFilter {
  tagIds: string[];
  status: StatusFilter;
  assignee: AssigneeChoice;
  sort: DealSort;
}

/** What the API takes for a choice; `undefined` filters nothing. */
export const assigneeFilterOf = (
  choice: AssigneeChoice,
): DealAssigneeFilter | undefined => {
  if (choice === "all") return undefined;
  if (choice === "user") return "user";
  if (choice === "none") return "none";
  return { agentId: choice };
};

const isStatus = (value: string | null): value is DealStatus =>
  (DEAL_STATUSES as readonly string[]).includes(value ?? "");

const isSort = (value: string | null): value is DealSort =>
  (DEAL_SORTS as readonly string[]).includes(value ?? "");

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** "user", "none" or an agent's id: anything else the API would refuse. */
const isAssignee = (value: string | null): value is string =>
  value === "user" || value === "none" || UUID.test(value ?? "");

/** What the URL asks for; anything it does not know is left out. */
export const readBoardFilter = (params: URLSearchParams): BoardUrlFilter => {
  const status = params.get(BOARD_PARAMS.status);
  const sort = params.get(BOARD_PARAMS.sort);
  const assignee = params.get(BOARD_PARAMS.assignee);
  return {
    tagIds: [...new Set(params.getAll(BOARD_PARAMS.tag))],
    status: isStatus(status) ? status : "all",
    assignee: isAssignee(assignee) ? assignee : "all",
    sort: isSort(sort) ? sort : "manual",
  };
};

/** What the API is asked: only the parts that filter. */
export const dealFilterOf = (
  search: string,
  {
    tagIds,
    status,
    assignee,
  }: Pick<BoardUrlFilter, "tagIds" | "status" | "assignee">,
): DealFilter => {
  const term = search.trim();
  const whose = assigneeFilterOf(assignee);
  return {
    ...(term ? { search: term } : {}),
    ...(tagIds.length > 0 ? { tagIds } : {}),
    ...(status !== "all" ? { statuses: [status] } : {}),
    ...(whose ? { assignee: whose } : {}),
  };
};

export const isBoardFiltered = (filter: DealFilter): boolean =>
  Boolean(
    filter.search ||
    filter.tagIds?.length ||
    filter.statuses?.length ||
    filter.assignee,
  );
