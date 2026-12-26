import { Box, Flex, Skeleton } from "@chakra-ui/react";
import { DelayedSkeleton } from "./DelayedSkeleton";
import { DetailPageSkeleton } from "./DetailPageSkeleton";

/** Page placeholder while the route or the session check is pending. */
export function RouteContentSkeleton() {
  return (
    <DelayedSkeleton>
      <Flex align="center" justify="space-between" gap={4} mb={6}>
        <Box flex={1}>
          <Skeleton h="24px" w="180px" mb={2} borderRadius="md" />
          <Skeleton h="14px" w="260px" maxW="full" borderRadius="md" />
        </Box>
        <Skeleton h="32px" w="120px" borderRadius="md" />
      </Flex>
      <DetailPageSkeleton variant="single" />
    </DelayedSkeleton>
  );
}
