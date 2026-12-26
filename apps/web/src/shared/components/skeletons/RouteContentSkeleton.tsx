import { Box } from "@chakra-ui/react";
import { FilterBarSkeleton } from "./FilterBarSkeleton";
import { DelayedSkeleton } from "./DelayedSkeleton";
import { DetailPageSkeleton } from "./DetailPageSkeleton";

/** Page placeholder while the route or the session check is pending. */
export function RouteContentSkeleton() {
  return (
    <DelayedSkeleton>
      <Box mb={6}>
        <FilterBarSkeleton header />
      </Box>
      <DetailPageSkeleton variant="single" />
    </DelayedSkeleton>
  );
}
