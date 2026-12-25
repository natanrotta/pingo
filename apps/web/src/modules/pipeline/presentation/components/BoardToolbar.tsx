import { memo, useMemo } from "react";
import { Box, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  DEAL_SORTS,
  DEAL_STATUSES,
  type AgentRefDTO,
} from "@pingo/shared-types";
import { TagDot, TagsFilterMenu, type TagWithCount } from "@/modules/contacts";
import type {
  DealSort,
  PipelineBoard,
} from "@/modules/pipeline/domain/entities/Pipeline";
import type {
  AssigneeChoice,
  StatusFilter,
} from "@/modules/pipeline/presentation/utils/boardFilters";
import { FiArrowUpDown, FiCircleDot, FiUserRound } from "@/shared/components/icons";
import { AssigneeAvatar } from "@/shared/components/ui/AssigneeAvatar";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";
import { PipelineSettingsMenu } from "./PipelineSettingsMenu";

interface BoardToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  tags: TagWithCount[];
  tagIds: readonly string[];
  onToggleTag: (tagId: string) => void;
  onClearTags: () => void;
  status: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  /** The agents a deal can be with (the active ones). */
  agents: readonly AgentRefDTO[];
  /** The illustration of the session's user, on the option of its deals. */
  userAvatarRef?: string | null;
  assignee: AssigneeChoice;
  onAssigneeChange: (assignee: AssigneeChoice) => void;
  sort: DealSort;
  onSortChange: (sort: DealSort) => void;
  counts: PipelineBoard | undefined;
  /** The gear at the end: the origin's stages and webhooks. */
  onEditStages?: () => void;
  onOpenWebhooks?: () => void;
  onEditStalled?: () => void;
}

/** The dot of each status in the menu: blue open, green won, red lost. */
const STATUS_DOT = { OPEN: "blue", WON: "green", LOST: "red" } as const;

/** Above the board: the search, the tags, the status, the assignee, the
 *  order and, at the end, how many deals match, open, won and lost, and the
 *  gear of the origin's settings. */
export const BoardToolbar = memo(function BoardToolbar({
  search,
  onSearchChange,
  tags,
  tagIds,
  onToggleTag,
  onClearTags,
  status,
  onStatusChange,
  agents,
  userAvatarRef,
  assignee,
  onAssigneeChange,
  sort,
  onSortChange,
  counts,
  onEditStages,
  onOpenWebhooks,
  onEditStalled,
}: BoardToolbarProps) {
  const { t } = useTranslation("pipeline");
  const { t: tc } = useTranslation("common");
  const assigneeOptions = useMemo(
    () => [
      { value: "all", label: t("deals.assignee.filter.all") },
      {
        value: "user",
        label: t("deals.assignee.filter.user"),
        icon: (
          <AssigneeAvatar
            assignee={{ type: "user", avatarRef: userAvatarRef }}
            size={16}
          />
        ),
      },
      {
        value: "none",
        label: tc("assignee.nobody"),
        icon: <AssigneeAvatar assignee={null} size={16} />,
      },
      ...agents.map((agent) => ({
        value: agent.id,
        label: agent.name,
        icon: (
          <AssigneeAvatar
            assignee={{ type: "agent", color: agent.color }}
            size={16}
          />
        ),
      })),
    ],
    [agents, userAvatarRef, t, tc],
  );
  const statusOptions = useMemo(
    () => [
      { value: "all" as const, label: t("deals.status.menu.all") },
      ...DEAL_STATUSES.map((value) => ({
        value,
        label: t(`deals.status.menu.${value}`),
        icon: <TagDot color={STATUS_DOT[value]} />,
      })),
    ],
    [t],
  );
  const sortOptions = useMemo(
    () =>
      DEAL_SORTS.map((value) => ({ value, label: t(`deals.sort.${value}`) })),
    [t],
  );
  return (
    <Flex gap="2" align="center" wrap="wrap" data-cy="pipeline-toolbar">
      <Box flex="1 1 240px" maxW="380px">
        <FilterBar
          size="sm"
          searchValue={search}
          onSearchChange={onSearchChange}
          searchPlaceholder={t("deals.search")}
        />
      </Box>
      <TagsFilterMenu
        tags={tags}
        tagIds={tagIds}
        onToggle={onToggleTag}
        onClear={onClearTags}
      />
      <FilterMenu<StatusFilter>
        label={t("deals.status.label")}
        icon={FiCircleDot}
        value={status}
        allValue="all"
        options={statusOptions}
        onChange={onStatusChange}
        dataCy="pipeline-status-filter"
      />
      <FilterMenu<AssigneeChoice>
        label={tc("assignee.label")}
        icon={FiUserRound}
        value={assignee}
        allValue="all"
        options={assigneeOptions}
        onChange={onAssigneeChange}
        dataCy="pipeline-assignee-filter"
      />
      <FilterMenu<DealSort>
        label={t("deals.sort.idle")}
        icon={FiArrowUpDown}
        value={sort}
        allValue="manual"
        options={sortOptions}
        onChange={onSortChange}
        dataCy="pipeline-sort"
      />
      <Box flex="1" />
      {counts ? <BoardSummary counts={counts} /> : null}
      {onEditStages && onOpenWebhooks ? (
        <PipelineSettingsMenu
          onEditStages={onEditStages}
          onOpenWebhooks={onOpenWebhooks}
          onEditStalled={onEditStalled}
        />
      ) : null}
    </Flex>
  );
});

const SUMMARY_DOTS = {
  open: "status.info.fg",
  won: "status.success.fg",
  lost: "status.error.fg",
} as const;

/** "12 negócios · • 9 em aberto · • 1 ganho · • 2 perdidos", in a pill. */
function BoardSummary({ counts }: { counts: PipelineBoard }) {
  const { t } = useTranslation("pipeline");
  return (
    <Flex
      align="center"
      gap="3"
      h="9"
      px="3.5"
      borderRadius="lg"
      borderWidth="1px"
      borderColor="border.subtle"
      bg="bg.surface"
      fontSize="sm"
      whiteSpace="nowrap"
      fontVariantNumeric="tabular-nums"
      data-cy="pipeline-summary"
    >
      <Text as="span" fontWeight="semibold" color="text.primary">
        {t("deals.total", { count: counts.total })}
      </Text>
      {(["open", "won", "lost"] as const).map((key) => (
        <Flex
          key={key}
          as="span"
          align="center"
          gap="1.5"
          color="text.secondary"
        >
          <Box
            as="span"
            aria-hidden
            boxSize="1.5"
            borderRadius="full"
            bg={SUMMARY_DOTS[key]}
          />
          {t(`deals.${key}`, { count: counts[key] })}
        </Flex>
      ))}
    </Flex>
  );
}
