import { Checkbox } from "@/components/ui/checkbox";
import { retryDeadline } from "@/core/errors/AppError";
import { LoadMoreFooter } from "@/shared/components/ui/LoadMoreFooter";
import { Fragment, memo, useLayoutEffect, useMemo, useRef } from "react";
import {
  Box,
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
import { gsap } from "@/shared/lib/motion/gsapRuntime";
import { useTranslation } from "react-i18next";
import { TagDot } from "@/modules/contacts";
import type {
  DealFilter,
  DealSort,
  PipelineStage,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { useDealColumn } from "@/modules/pipeline/application/query/usePipelineDeals";
import { FiFlag, FiLock, FiPlus } from "@/shared/components/icons";
import type { DealActions } from "./DealCardView";
import { useDragFeedback } from "./dragFeedback";
import { type DragData, SortableDealCard } from "./SortableDealCard";

export const COLUMN_WIDTH = "300px";

/** dnd-kit moves nothing: the shadow of the dragged card makes the room. */
const keepInPlace: SortingStrategy = () => null;

interface StageColumnProps extends DealActions {
  selectedIds?: ReadonlySet<string>;
  onCardsRemoved?: (ids: string[]) => void;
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
  selectedIds,
  onCardsRemoved,
  onSelect,
  ...actions
}: StageColumnProps) {
  const { t } = useTranslation("pipeline");
  const column = useDealColumn(pipelineId, stage.id, filter, sort);
  const deals = useMemo(
    () => column.data?.pages.flatMap((page) => page.deals) ?? [],
    [column.data],
  );
  const items = useMemo(() => deals.map((deal) => deal.id), [deals]);
  // Old pages can remain on screen briefly during a filter change.
  const select = column.isPlaceholderData ? undefined : onSelect;
  const previous = useRef(items);
  useLayoutEffect(() => {
    const loaded = new Set(items);
    const gone = previous.current.filter(
      (id) => !loaded.has(id) && selectedIds?.has(id),
    );
    previous.current = items;
    if (gone.length) onCardsRemoved?.(gone);
  }, [items, onCardsRemoved, selectedIds]);
  const picked = items.filter((id) => selectedIds?.has(id)).length;
  const { draggingId, dragHeight } = useDragFeedback();
  const isTarget = dropSlot !== null;
  // The shadow goes before the card at the slot (the dragged one left out),
  // or after the last one.
  const rest = draggingId ? items.filter((id) => id !== draggingId) : items;
  const shadowBefore = dropSlot !== null ? (rest[dropSlot] ?? null) : null;
  const shadowAtEnd = dropSlot !== null && shadowBefore === null;
  const list = useRef<HTMLDivElement | null>(null);
  const tops = useRef(new Map<string, number>());

  // While a card is dragged, the cards the shadow pushes glide to their new
  // place instead of jumping (FLIP: from where they were drawn to where they are).
  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    const isDragging = draggingId !== null;
    element.querySelectorAll<HTMLElement>("[data-deal-id]").forEach((card) => {
      const id = card.dataset.dealId ?? "";
      const top = card.offsetTop;
      const before = tops.current.get(id);
      if (
        isDragging &&
        id !== draggingId &&
        before !== undefined &&
        before !== top
      ) {
        gsap.fromTo(
          card,
          { y: before - top },
          { y: 0, duration: 0.22, ease: "power2.out", overwrite: "auto" },
        );
      }
      tops.current.set(id, top);
    });
  }, [dropSlot, draggingId, deals]);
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
        {select && items.length ? (
          <Checkbox
            size="sm"
            colorPalette="brand"
            checked={
              picked === items.length ? true : picked ? "indeterminate" : false
            }
            onCheckedChange={() => select?.(items)}
            inputProps={{
              "aria-label": t("bulk.selectStage", {
                name: stage.name,
                count: items.length,
              }),
            }}
          />
        ) : null}
        <TagDot color={stage.color} />
        <Text
          minW={0}
          fontSize="sm"
          fontWeight="semibold"
          color="text.primary"
          truncate
        >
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
          <VisuallyHidden>
            {t("deals.total", { count: count ?? 0 })}
          </VisuallyHidden>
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
      <Stack
        ref={(element: HTMLDivElement | null) => {
          list.current = element;
          setNodeRef(element);
        }}
        position="relative"
        gap="2"
        overflowY="auto"
        minH={0}
        flex="1"
        px="0.5"
        pb={selectedIds?.size ? "20" : "1"}
        data-stage-list={stage.id}
      >
        <SortableContext items={items} strategy={keepInPlace}>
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
              <Button
                size="xs"
                variant="outline"
                onClick={() => void column.refetch()}
              >
                {t("error.retry")}
              </Button>
            </Stack>
          ) : deals.length === 0 && isTarget ? (
            <DropShadow height={dragHeight} />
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
            <>
              {deals.map((deal) => (
                <Fragment key={deal.id}>
                  {shadowBefore === deal.id ? (
                    <DropShadow height={dragHeight} />
                  ) : null}
                  <SortableDealCard
                    deal={deal}
                    now={now}
                    {...actions}
                    selected={selectedIds?.has(deal.id)}
                    onSelect={select}
                  />
                </Fragment>
              ))}
              {shadowAtEnd ? <DropShadow height={dragHeight} /> : null}
            </>
          )}
        </SortableContext>
        {column.hasNextPage ? (
          <LoadMoreFooter
            failed={column.isFetchNextPageError}
            retryAt={retryDeadline(column)}
            isLoading={column.isFetching || column.isPlaceholderData}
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
            // The list scrolls and clips: the ring is drawn inside the button.
            _focusVisible={{
              outline: "2px solid",
              outlineColor: "border.focus",
              outlineOffset: "-2px",
            }}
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

/** Where the dragged card would land: a hollow of its height that opens
 *  between the cards (or on top, or at the bottom). */
function DropShadow({ height }: { height: number }) {
  const node = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    if (!node.current) return undefined;
    const tween = gsap.fromTo(
      node.current,
      { height: 0, opacity: 0 },
      { height, opacity: 1, duration: 0.2, ease: "power2.out" },
    );
    return () => {
      tween.kill();
    };
  }, [height]);
  return (
    <Box
      ref={node}
      aria-hidden
      flexShrink={0}
      h={`${height}px`}
      borderRadius="xl"
      borderWidth="1.5px"
      borderStyle="dashed"
      borderColor="border.strong"
      bg="bg.emphasized"
      boxShadow="inset 0 2px 6px {colors.border.subtle}"
      data-cy="pipeline-drop-shadow"
    />
  );
}
