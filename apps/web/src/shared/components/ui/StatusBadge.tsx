import { memo } from "react";
import { Badge, Box, type BadgeProps } from "@chakra-ui/react";

export type StatusTone =
  "success" | "warning" | "error" | "info" | "scheduled" | "neutral";

// The pill (`.pl`): a status tint and its ink. Warning is violet on purpose:
// the project has no yellow or orange.
const TONES: Record<StatusTone, Pick<BadgeProps, "bg" | "color">> = {
  success: { bg: "status.success.bg", color: "status.success.fg" },
  warning: { bg: "status.warning.bg", color: "status.warning.fg" },
  error: { bg: "status.error.bg", color: "status.error.fg" },
  info: { bg: "status.info.bg", color: "status.info.fg" },
  scheduled: { bg: "status.scheduled.bg", color: "status.scheduled.fg" },
  neutral: { bg: "status.neutral.bg", color: "status.neutral.fg" },
};

type StatusDotProps =
  { tone: StatusTone } | { color: string; ringColor: string };

/** Filters share the badge ink. Pipeline choices use their tag color and ring. */
export function StatusDot(props: StatusDotProps) {
  return (
    <Box
      as="span"
      aria-hidden
      display="inline-block"
      boxSize="2"
      flexShrink={0}
      borderRadius="full"
      {...("tone" in props
        ? { "data-tone": props.tone, bg: TONES[props.tone].color }
        : {
            bg: props.color,
            outline: "2.5px solid",
            outlineColor: props.ringColor,
          })}
    />
  );
}

interface StatusBadgeProps extends Omit<BadgeProps, "colorScheme"> {
  status: StatusTone;
  label: string;
  /** A transient state blinks its dot (pairing, sending). */
  isPending?: boolean;
  /** A live state (a connected device) breathes a ring around its dot. */
  isLive?: boolean;
  /** Without the leading dot (`.pl.nodot`). */
  hideDot?: boolean;
}

/** The pill: a state in a word, tinted by its tone, with a dot. */
function StatusBadgeComponent({
  status,
  label,
  isPending = false,
  isLive = false,
  hideDot = false,
  ...props
}: StatusBadgeProps) {
  return (
    <Badge {...TONES[status]} data-tone={status} {...props}>
      {hideDot ? null : (
        <Box
          as="span"
          aria-hidden
          position="relative"
          w="6px"
          h="6px"
          borderRadius="full"
          bg="currentColor"
          flexShrink={0}
          animation={
            isPending ? "statusBlink 1.8s ease-in-out infinite" : undefined
          }
          _after={
            isLive
              ? {
                  content: '""',
                  position: "absolute",
                  inset: 0,
                  borderRadius: "full",
                  bg: "currentColor",
                  animation:
                    "pingo-ping 2.2s cubic-bezier(0, 0, 0.2, 1) infinite",
                  // Less motion: a still, soft ring around the dot instead of
                  // a ping that would rest on its last (invisible) frame.
                  _motionReduce: {
                    animation: "none",
                    transform: "scale(2.2)",
                    opacity: 0.25,
                  },
                }
              : undefined
          }
        />
      )}
      {label}
    </Badge>
  );
}

export const StatusBadge = memo(StatusBadgeComponent);
