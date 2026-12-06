import { memo, useMemo, useState } from "react";
import { Box, Flex, Skeleton, Stack } from "@chakra-ui/react";
import {
  type Announcements,
  closestCorners,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useTranslation } from "react-i18next";
import type {
  DealCard,
  DealFilter,
  DealSort,
  PipelineBoard as BoardCounts,
  PipelineStage,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { type DropPlace, dropPlace } from "@/modules/pipeline/presentation/utils/dealMove";
import { type DealActions, DealCardView } from "./DealCardView";
import type { DragData } from "./SortableDealCard";
import { COLUMN_WIDTH, StageColumn } from "./StageColumn";

interface PipelineBoardProps extends DealActions {
  pipelineId: string;
  stages: PipelineStage[];
  counts: BoardCounts | undefined;
  filter: DealFilter;
  sort: DealSort;
  isFiltered: boolean;
  now: number;
  onAdd: (stage: PipelineStage) => void;
  /** A card dropped somewhere it can go. */
  onMove: (deal: DealCard, toStageId: string, place: DropPlace) => void;
  /** An open card dropped on Concluído: won or lost is asked first. */
  onDropOnExit: (deal: DealCard) => void;
}

const dataOf = (data: unknown): DragData | undefined => data as DragData | undefined;
const noop = () => undefined;

/** The stages of an origin side by side, Base first and Concluído last, each
 *  a column of its deals; the board scrolls sideways. A card is dragged to any
 *  place of any column; in a time order, only to another column (its top). */
export const PipelineBoard = memo(function PipelineBoard({
  stages,
  counts,
  onAdd,
  onMove,
  onDropOnExit,
  ...column
}: PipelineBoardProps) {
  const { t } = useTranslation("pipeline");
  const [active, setActive] = useState<DealCard | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const stageName = useMemo(() => {
    const names = new Map(stages.map((stage) => [stage.id, stage.name]));
    return (data: unknown) => names.get(dataOf(data)?.stageId ?? "") ?? "";
  }, [stages]);
  const announcements = useMemo<Announcements>(() => {
    const nameOf = (data: unknown) => {
      const value = dataOf(data);
      return value?.type === "card" ? value.deal.contact.name : "";
    };
    return {
      onDragStart: ({ active: dragged }) =>
        t("deals.drag.pickedUp", { name: nameOf(dragged.data.current) }),
      onDragOver: ({ active: dragged, over }) =>
        over
          ? t("deals.drag.over", {
              name: nameOf(dragged.data.current),
              stage: stageName(over.data.current),
            })
          : undefined,
      onDragEnd: ({ active: dragged, over }) =>
        over
          ? t("deals.drag.dropped", {
              name: nameOf(dragged.data.current),
              stage: stageName(over.data.current),
            })
          : t("deals.drag.cancelled", { name: nameOf(dragged.data.current) }),
      onDragCancel: ({ active: dragged }) =>
        t("deals.drag.cancelled", { name: nameOf(dragged.data.current) }),
    };
  }, [t, stageName]);

  const onDragStart = ({ active: dragged }: DragStartEvent) => {
    const data = dataOf(dragged.data.current);
    setActive(data?.type === "card" ? data.deal : null);
  };

  const onDragEnd = ({ active: dragged, over }: DragEndEvent) => {
    setActive(null);
    const from = dataOf(dragged.data.current);
    const to = dataOf(over?.data.current);
    if (!over || from?.type !== "card" || !to) return;
    const { deal } = from;
    const target = stages.find((stage) => stage.id === to.stageId);
    if (!target) return;
    const sameStage = target.id === deal.stageId;
    if (target.kind === "EXIT" && deal.status === "OPEN") {
      onDropOnExit(deal);
      return;
    }
    if (column.sort !== "manual") {
      if (!sameStage) onMove(deal, target.id, { index: 0 });
      return;
    }
    const sortable = (over.data.current as { sortable?: { items: string[]; index: number } })
      .sortable;
    const items = to.type === "card" && sortable ? sortable.items : to.type === "stage" ? to.items : [];
    const overIndex = to.type === "card" && sortable ? sortable.index : null;
    if (sameStage && over.id === deal.id) return;
    const place = dropPlace(items, deal.id, overIndex);
    if (sameStage && items.indexOf(deal.id) === place.index) return;
    onMove(deal, target.id, place);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      accessibility={{
        announcements,
        screenReaderInstructions: { draggable: t("deals.drag.instructions") },
      }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActive(null)}
    >
      <Flex
        gap="3"
        overflowX="auto"
        pb="2"
        align="stretch"
        h="calc(100dvh - 260px)"
        minH="420px"
        data-cy="pipeline-board"
      >
        {stages.map((stage) => (
          <StageColumn
            key={stage.id}
            stage={stage}
            count={counts?.stages.find((item) => item.stageId === stage.id)?.count}
            onAdd={stage.kind === "EXIT" ? undefined : onAdd}
            {...column}
          />
        ))}
      </Flex>
      <DragOverlay>
        {active ? (
          <Box w={COLUMN_WIDTH} boxShadow="lg" borderRadius="10px" transform="rotate(2deg)" cursor="grabbing">
            <DealCardView
              deal={active}
              now={column.now}
              onOpen={noop}
              onClose={noop}
              onReopen={noop}
              onRemove={noop}
            />
          </Box>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
});

/** The board while it loads: four columns of the same width. */
export function PipelineBoardSkeleton() {
  return (
    <Flex gap="3" overflow="hidden" aria-hidden data-cy="pipeline-board-skeleton">
      {[0, 1, 2, 3].map((column) => (
        <Stack key={column} flex={`0 0 ${COLUMN_WIDTH}`} gap="2" p="2" borderRadius="12px" bg="bg.subtle">
          <Skeleton h="6" w="50%" />
          <Skeleton h="20" />
          <Skeleton h="20" />
        </Stack>
      ))}
    </Flex>
  );
}
