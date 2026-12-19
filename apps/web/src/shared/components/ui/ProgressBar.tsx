import { memo } from "react";
import { Box } from "@chakra-ui/react";

interface ProgressBarProps {
  /** From 0 to 1. */
  value: number;
  ariaLabel: string;
  /** `success`: a budget being spent (a quota); `info` (default): work in
   *  progress. */
  tone?: "info" | "success";
}

/** How much of a known amount of work is done, such as an upload. */
export const ProgressBar = memo(function ProgressBar({
  value,
  ariaLabel,
  tone = "info",
}: ProgressBarProps) {
  const percent = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <Box
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      h={1}
      w="full"
      bg="bg.muted"
      borderRadius="full"
      overflow="hidden"
    >
      <Box
        h="full"
        bg={`status.${tone}.solid`}
        borderRadius="full"
        transitionProperty="transform" transitionDuration="fast" transformOrigin="left" _motionReduce={{transition:"none"}}
 style={{transform:`scaleX(${percent/100})`}}
      />
    </Box>
  );
});
