import { memo } from "react";
import { Flex, Skeleton, Stack } from "@chakra-ui/react";
import type {
  DealFilter,
  DealSort,
  PipelineBoard as BoardCounts,
  PipelineStage,
} from "@/modules/pipeline/domain/entities/Pipeline";
import type { DealActions } from "./DealCardView";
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
}

/** The stages of an origin side by side, Base first and Concluído last, each
 *  a column of its deals; the board scrolls sideways. */
export const PipelineBoard = memo(function PipelineBoard({
  stages,
  counts,
  onAdd,
  ...column
}: PipelineBoardProps) {
  return (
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
