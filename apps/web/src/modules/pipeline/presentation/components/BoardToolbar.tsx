import { memo, useMemo } from "react";
import { Box, Button, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { DEAL_SORTS, DEAL_STATUSES } from "@pingo/shared-types";
import { TagsFilterMenu, type TagWithCount } from "@/modules/contacts";
import type {
  DealSort,
  PipelineBoard,
} from "@/modules/pipeline/domain/entities/Pipeline";
import type { StatusFilter } from "@/modules/pipeline/presentation/utils/boardFilters";
import { FiPlus, FiUsers } from "@/shared/components/icons";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";

interface BoardToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  tags: TagWithCount[];
  tagIds: readonly string[];
  onToggleTag: (tagId: string) => void;
  onClearTags: () => void;
  status: StatusFilter;
  onStatusChange: (status: StatusFilter) => void;
  sort: DealSort;
  onSortChange: (sort: DealSort) => void;
  counts: PipelineBoard | undefined;
  onAdd: () => void;
  onImport: () => void;
}

/** Above the board: the search, the tags, the status, the order, how many
 *  deals match, "Importar da base" and "Adicionar negócio". */
export const BoardToolbar = memo(function BoardToolbar({
  search,
  onSearchChange,
  tags,
  tagIds,
  onToggleTag,
  onClearTags,
  status,
  onStatusChange,
  sort,
  onSortChange,
  counts,
  onAdd,
  onImport,
}: BoardToolbarProps) {
  const { t } = useTranslation("pipeline");
  const statusOptions = useMemo(
    () => [
      { value: "all" as const, label: t("deals.status.all") },
      ...DEAL_STATUSES.map((value) => ({ value, label: t(`deals.status.${value}`) })),
    ],
    [t],
  );
  const sortOptions = useMemo(
    () => DEAL_SORTS.map((value) => ({ value, label: t(`deals.sort.${value}`) })),
    [t],
  );
  const summary = counts
    ? [
        t("deals.total", { count: counts.total }),
        t("deals.open", { count: counts.open }),
        t("deals.won", { count: counts.won }),
        t("deals.lost", { count: counts.lost }),
      ].join(" · ")
    : null;

  return (
    <Flex gap="2" align="center" wrap="wrap" mb="3" data-cy="pipeline-toolbar">
      <Box flex="1 1 240px" maxW="360px">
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
        value={status}
        allValue="all"
        options={statusOptions}
        onChange={onStatusChange}
        dataCy="pipeline-status-filter"
      />
      <FilterMenu<DealSort>
        label={t("deals.sort.label")}
        value={sort}
        allValue="manual"
        options={sortOptions}
        onChange={onSortChange}
        dataCy="pipeline-sort"
      />
      <Text flex="1" fontSize="sm" color="text.muted" textAlign="end" minW="max-content" data-cy="pipeline-summary">
        {summary}
      </Text>
      <Button size="sm" variant="outline" onClick={onImport} data-cy="pipeline-import">
        <FiUsers aria-hidden />
        {t("deals.import.open")}
      </Button>
      <Button size="sm" onClick={onAdd} data-cy="pipeline-add-deal">
        <FiPlus aria-hidden />
        {t("deals.add")}
      </Button>
    </Flex>
  );
});
