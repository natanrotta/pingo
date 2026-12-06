import { memo } from "react";
import { chakra } from "@chakra-ui/react";
import type { StatusTone } from "@/shared/components/ui/StatusBadge";

const STROKES: Record<StatusTone, string> = {
  success: "status.success.solid",
  warning: "status.warning.solid",
  error: "status.error.solid",
  info: "status.info.solid",
  scheduled: "status.scheduled.solid",
  neutral: "status.neutral.fg",
};

const SIZE = 24;
const WIDTH = 3;
const RADIUS = (SIZE - WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

interface RingProgressProps {
  /** From 0 to 1. */
  value: number;
  /** The color of the done part: the state of the work. */
  tone?: StatusTone;
  ariaLabel: string;
}

/** How much of a known amount of work is done, as a small ring beside its
 *  numbers (a campaign's sends). */
export const RingProgress = memo(function RingProgress({
  value,
  tone = "info",
  ariaLabel,
}: RingProgressProps) {
  const share = Math.min(1, Math.max(0, value));
  const percent = Math.round(share * 100);
  return (
    <chakra.svg
      role="progressbar"
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      boxSize="6"
      flexShrink={0}
      transform="rotate(-90deg)"
      data-cy="ring-progress"
      data-tone={tone}
    >
      <chakra.circle
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={RADIUS}
        fill="none"
        stroke="border.subtle"
        strokeWidth={WIDTH}
      />
      {share > 0 ? (
        <chakra.circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          stroke={STROKES[tone]}
          strokeWidth={WIDTH}
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - share)}
          transition="stroke-dashoffset 200ms ease"
        />
      ) : null}
    </chakra.svg>
  );
});
