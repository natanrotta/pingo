import { memo, useMemo } from "react";
import {
  Button,
  Flex,
  Icon,
  IconButton,
  Skeleton,
  Stack,
  Text,
  VisuallyHidden,
} from "@chakra-ui/react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, type SortingStrategy } from "@dnd-kit/sortable";
import { useTranslation } from "react-i18next";
import { LoadMoreFooter, TagDot } from "@/modules/contacts";
import type {
  DealFilter,
  DealSort,
  PipelineStage,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { useDealColumn } from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import { FiFlag, FiLock, FiPlus } from "@/shared/components/icons";
import type { DealActions } from "./DealCardView";
import { dropEdgeOf, useDragFeedback } from "./dragFeedback";
import { type DragData, SortableDealCard } from "./SortableDealCard";

export const COLUMN_WIDTH = "300px";

/** The cards never shift under a dragged one: the line says where it goes. */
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
  /** Where the card being dragged would go here; null when not here. */
  dropSlot: number | null;
}

/** One stage of the board: its header (color, name, count, entry or exit),
 *  its deals a page at a time and, but in Concluído, "Adicionar negócio" at
 *  the end. */
export const StageColumn = memo(function StageColumn({
  pipelineId,
  stage,
  count,
  filter,
  sort,
  isFiltered,
  now,
  onAdd,
  dropSlot,
  ...actions
}: StageColumnProps) {
  const { t } = useTranslation("pipeline");
  const column = useDealColumn(pipelineId, stage.id, filter, sort);
  const deals = useMemo(
    () => column.data?.pages.flatMap((page) => page.deals) ?? [],
    [column.data],
  );
  const items = useMemo(() => deals.map((deal) => deal.id), [deals]);
  const { draggingId } = useDragFeedback();
  const drop = dropEdgeOf(items, draggingId, dropSlot);
  const isTarget = dropSlot !== null;
  const { setNodeRef, isOver } = useDroppable({
    id: `stage:${stage.id}`,
    data: { type: "stage", stageId: stage.id, items } satisfies DragData,
  });
  const fixed =
    stage.kind === "ENTRY"
      ? { label: t("deals.entry"), title: t("deals.entryLocked"), icon: FiLock }
      : stage.kind === "EXIT"
        ? { label: t("deals.exit"), title: t("deals.exitLocked"), icon: FiFlag }
        : null;
  const FixedIcon = fixed?.icon;

  return (
    <Stack
      as="section"
      aria-label={stage.name}
      flex={`0 0 ${COLUMN_WIDTH}`}
      gap="1"
      p="2"
      borderRadius="2xl"
      borderWidth="1px"
      borderColor={isOver || isTarget ? "border.focus" : "border.subtle"}
      bg={isTarget ? "bg.emphasized" : "bg.subtle"}
      transition="border-color 0.15s, background-color 0.15s"
      h="full"
      minH={0}
      data-cy="pipeline-stage"
    >
      <Flex align="center" gap="2" ps="2" pe="1" minH="10">
        <TagDot color={stage.color} />
        <Text minW={0} fontSize="sm" fontWeight="semibold" color="text.primary" truncate>
          {stage.name}
        </Text>
        <Flex
          align="center"
          justify="center"
          minW="5"
          h="5"
          px="1.5"
          borderRadius="full"
          borderWidth="1px"
          borderColor="border.subtle"
          bg="bg.surface"
          fontSize="2xs"
          fontWeight="semibold"
          color="text.secondary"
          fontVariantNumeric="tabular-nums"
          data-cy="pipeline-stage-count"
        >
          <span aria-hidden>{count ?? 0}</span>
          <VisuallyHidden>{t("deals.total", { count: count ?? 0 })}</VisuallyHidden>
        </Flex>
        {fixed && FixedIcon ? (
          <Flex
            align="center"
            gap="1"
            h="5"
            px="1.5"
            borderRadius="md"
            bg="bg.emphasized"
            fontSize="2xs"
            fontWeight="medium"
            color="text.muted"
            title={fixed.title}
          >
            <Icon boxSize="2.5" aria-hidden>
              <FixedIcon />
            </Icon>
            {fixed.label}
          </Flex>
        ) : null}
        <Flex flex="1" />
        {onAdd ? (
          <IconButton
            aria-label={t("deals.addTo", { stage: stage.name })}
            size="xs"
            variant="ghost"
            color="text.muted"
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
          strategy={keepInPlace}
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
            <Text
              fontSize="xs"
              color="text.muted"
              textAlign="center"
              py="6"
              px="2"
              borderWidth="1px"
              borderStyle="dashed"
              borderColor="border.subtle"
              borderRadius="xl"
            >
              {isFiltered ? t("deals.emptyFiltered") : t("board.emptyStage")}
            </Text>
          ) : (
            deals.map((deal) => (
              <SortableDealCard
                key={deal.id}
                deal={deal}
                now={now}
                dropEdge={drop?.id === deal.id ? drop.edge : undefined}
                {...actions}
              />
            ))
          )}
        </SortableContext>
        {column.hasNextPage ? (
          <LoadMoreFooter
            isLoading={column.isFetchingNextPage}
            onLoadMore={() => void column.fetchNextPage()}
          />
        ) : null}
        {onAdd && !column.isPending ? (
          <Button
            size="sm"
            variant="ghost"
            color="text.muted"
            fontWeight="normal"
            flexShrink={0}
            _hover={{ bg: "bg.emphasized", color: "text.primary" }}
            onClick={() => onAdd(stage)}
            data-cy="pipeline-stage-add-bottom"
          >
            <FiPlus aria-hidden />
            {t("deals.add")}
          </Button>
        ) : null}
      </Stack>
    </Stack>
  );
});
