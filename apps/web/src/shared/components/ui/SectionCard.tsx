import { memo, useRef, type PropsWithChildren } from "react";
import { Box, type BoxProps } from "@chakra-ui/react";
import { MOTION, useEnterOnMount } from "@/shared/lib/motion";

interface SectionCardProps extends Omit<BoxProps, "ref"> {
  /** Disable when a parent handles the entrance, or for a placeholder. */
  animateOnMount?: boolean;
  isInteractive?: boolean;
  accentColor?: string;
  variant?: "default" | "sunken";
}

const variantStyles = {
  default: {
    bg: "bg.surface",
    borderWidth: "1px",
    borderColor: "border.subtle",
    boxShadow: "shadow.card",
  },
  sunken: {
    bg: "bg.sunken",
    boxShadow: "shadow.inner",
    borderWidth: "1px",
    borderColor: "border.subtle",
  },
} as const;

function SectionCardComponent({
  children,
  animateOnMount = true,
  isInteractive = false,
  accentColor,
  variant = "default",
  ...props
}: PropsWithChildren<SectionCardProps>) {
  const styles = variantStyles[variant];
  const rootRef = useRef<HTMLDivElement>(null);
  // The card rises 6px into place when it mounts.
  useEnterOnMount(rootRef, { y: 6, durationMs: MOTION.enter });

  return (
    <Box
      ref={animateOnMount ? rootRef : undefined}
      {...styles}
      borderRadius="2xl"
      p={{ base: 4, md: 5 }}
      borderLeftWidth={accentColor ? "3px" : undefined}
      borderLeftColor={accentColor}
      transition="box-shadow 0.2s cubic-bezier(0.22, 1, 0.36, 1), transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)"
      {...(isInteractive && {
        cursor: "pointer",
        _hover: {
          boxShadow: "shadow.cardHover",
          transform: "translateY(-2px)",
        },
        _active: {
          transform: "translateY(0)",
        },
      })}
      {...props}
    >
      {children}
    </Box>
  );
}

export const SectionCard = memo(SectionCardComponent);
