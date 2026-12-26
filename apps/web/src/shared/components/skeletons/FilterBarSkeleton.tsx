import { Box, Flex, Skeleton } from "@chakra-ui/react";

export function FilterBarSkeleton({
  header = false,
}: { header?: boolean } = {}) {
  return (
    <Flex align="center" gap={header ? 4 : 3}>
      {header ? (
        <Box flex={1}>
          <Skeleton h="24px" w="180px" mb={2} borderRadius="md" />
          <Skeleton h="14px" w="260px" maxW="full" borderRadius="md" />
        </Box>
      ) : (
        <Skeleton
          h="36px"
          flex={1}
          maxW={{ md: "360px" }}
          minW={0}
          borderRadius="md"
        />
      )}
      <Skeleton h="32px" w="120px" borderRadius="md" flexShrink={0} ml="auto" />
    </Flex>
  );
}
