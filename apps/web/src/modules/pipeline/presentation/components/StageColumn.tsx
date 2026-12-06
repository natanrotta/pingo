import { memo, useMemo } from "react";
import { Button, Flex, IconButton, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  type SortingStrategy,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { useTranslation } from "react-i18next";
import { LoadMoreFooter, TagDot } from "@/modules/contacts";
import type {
  DealFilter,
  DealSort,
  PipelineStage,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { useDealColumn } from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import { FiPlus } from "@/shared/components/icons";
import { CountBadge } from "@/shared/components/ui/CountBadge";
import type { DealActions } from "./DealCardView";
import { type DragData, SortableDealCard } from "./SortableDealCard";

export const COLUMN_WIDTH = "280px";

/** In a time order a column is not reordered by hand: nothing makes room. */
const keepInPlace: SortingStrategy = () => null;

interface StageColumnProps extends DealActions {
  pipelineId: string;
  stage: PipelineStage;
  /** Deals that match the filter here, from the board's counts. */
  count: number | undefined;
  filter: DealFilter;
  sort: DealSort;
  isFiltered: boolean;
  now: number;
  /** "+" in the header: a new deal here. Not in Concluído. */
  onAdd?: (stage: PipelineStage) => void;
}

/** One stage of the board: its header (color, name, count, entry or exit)
 *  and its deals, a page at a time. */
export const StageColumn = memo(function StageColumn({
  pipelineId,
  stage,
  count,
  filter,
  sort,
  isFiltered,
  now,
  onAdd,
  ...actions
}: StageColumnProps) {
  const { t } = useTranslation("pipeline");
  const column = useDealColumn(pipelineId, stage.id, filter, sort);
  const deals = useMemo(
    () => column.data?.pages.flatMap((page) => page.deals) ?? [],
    [column.data],
  );
  const items = useMemo(() => deals.map((deal) => deal.id), [deals]);
  const { setNodeRef, isOver } = useDroppable({
    id: `stage:${stage.id}`,
    data: { type: "stage", stageId: stage.id, items } satisfies DragData,
  });
  const fixed =
    stage.kind === "ENTRY" ? t("deals.entry") : stage.kind === "EXIT" ? t("deals.exit") : null;

  return (
    <Stack
      as="section"
      aria-label={stage.name}
      flex={`0 0 ${COLUMN_WIDTH}`}
      gap="2"
      p="2"
      borderRadius="12px"
      bg="bg.subtle"
      borderWidth="1px"
      borderColor={isOver ? "border.focus" : "border.subtle"}
      maxH="full"
      minH={0}
      data-cy="pipeline-stage"
    >
      <Flex align="center" gap="2" px="1" minH="8">
        <TagDot color={stage.color} />
        <Text flex="1" minW={0} fontSize="sm" fontWeight="semibold" truncate>
          {stage.name}
        </Text>
        {fixed ? (
          <Text fontSize="2xs" color="text.muted" textTransform="uppercase" letterSpacing="wide">
            {fixed}
          </Text>
        ) : null}
        <CountBadge
          count={count ?? 0}
          max={Number.MAX_SAFE_INTEGER}
          variant="subtle"
          ariaLabel={t("deals.total", { count: count ?? 0 })}
        />
        {onAdd ? (
          <IconButton
            aria-label={t("deals.addTo", { stage: stage.name })}
            size="2xs"
            variant="ghost"
            onClick={() => onAdd(stage)}
            data-cy="pipeline-stage-add-deal"
          >
            <FiPlus />
          </IconButton>
        ) : null}
      </Flex>
      <Stack ref={setNodeRef} gap="2" overflowY="auto" minH={0} flex="1" px="0.5" pb="1">
        <SortableContext
          items={items}
          strategy={sort === "manual" ? verticalListSortingStrategy : keepInPlace}
        >
          {column.isPending ? (
            <>
              <Skeleton h="20" borderRadius="10px" />
              <Skeleton h="20" borderRadius="10px" />
            </>
          ) : column.isError && deals.length === 0 ? (
            <Stack gap="2" align="center" py="6" px="2" role="alert">
              <Text fontSize="xs" color="text.muted" textAlign="center">
                {t("deals.columnError")}
              </Text>
              <Button size="xs" variant="outline" onClick={() => void column.refetch()}>
                {t("error.retry")}
              </Button>
            </Stack>
          ) : deals.length === 0 ? (
            <Text fontSize="xs" color="text.muted" textAlign="center" py="6" px="2">
              {isFiltered ? t("deals.emptyFiltered") : t("board.emptyStage")}
            </Text>
          ) : (
            deals.map((deal) => (
              <SortableDealCard key={deal.id} deal={deal} now={now} {...actions} />
            ))
          )}
        </SortableContext>
        {column.hasNextPage ? (
          <LoadMoreFooter
            isLoading={column.isFetchingNextPage}
            onLoadMore={() => void column.fetchNextPage()}
          />
        ) : null}
      </Stack>
    </Stack>
  );
});
