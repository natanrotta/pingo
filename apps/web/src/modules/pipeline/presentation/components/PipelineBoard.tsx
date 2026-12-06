import { memo } from "react";
import { Box, Flex, Skeleton, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { TagDot } from "@/modules/contacts";
import type { PipelineStageWithCount } from "@/modules/pipeline/domain/entities/Pipeline";
import { CountBadge } from "@/shared/components/ui/CountBadge";

const COLUMN_WIDTH = "280px";

interface PipelineBoardProps {
  stages: PipelineStageWithCount[];
}

/** The stages of an origin side by side, Base first and Concluído last, each
 *  a column the deals go in. */
export const PipelineBoard = memo(function PipelineBoard({ stages }: PipelineBoardProps) {
  const { t } = useTranslation("pipeline");
  return (
    <Flex gap="3" overflowX="auto" pb="2" align="stretch" minH="420px" data-cy="pipeline-board">
      {stages.map((stage) => (
        <Stack
          key={stage.id}
          as="section"
          aria-label={stage.name}
          flex={`0 0 ${COLUMN_WIDTH}`}
          gap="2"
          p="2"
          borderRadius="12px"
          bg="bg.subtle"
          borderWidth="1px"
          borderColor="border.subtle"
          data-cy="pipeline-stage"
        >
          <Flex align="center" gap="2" px="1" minH="8">
            <TagDot color={stage.color} />
            <Text flex="1" minW={0} fontSize="sm" fontWeight="semibold" truncate>
              {stage.name}
            </Text>
            <CountBadge
              count={stage.dealCount}
              max={Number.MAX_SAFE_INTEGER}
              variant="subtle"
              ariaLabel={t("switcher.deals", { count: stage.dealCount })}
            />
          </Flex>
          <Box flex="1" display="grid" placeItems="center" px="2">
            <Text fontSize="xs" color="text.muted" textAlign="center">
              {t("board.emptyStage")}
            </Text>
          </Box>
        </Stack>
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
