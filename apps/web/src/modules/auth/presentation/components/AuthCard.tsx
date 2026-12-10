import { useRef, type PropsWithChildren } from "react";
import { Box, Heading, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useEnterOnMount } from "@/shared/lib/motion";

/** Horizontal distance the card travels on a sign-in ↔ register swap. */
const SWAP_OFFSET = 64;

interface AuthCardProps extends PropsWithChildren {
  /** `split`: the floating card next to the hero. `centered`: the secondary
   *  steps, which carry the platform name above the title instead. */
  variant: "split" | "centered";
  title: string;
  subtitle: string;
  /** Side the card slides in from after switching between sign-in and
   *  register; without it the card fades up. */
  enterFrom?: "left" | "right";
}

export function AuthCard({
  variant,
  title,
  subtitle,
  enterFrom,
  children,
}: AuthCardProps) {
  const { t } = useTranslation("common");
  const isSplit = variant === "split";

  const rootRef = useRef<HTMLDivElement>(null);
  useEnterOnMount(
    rootRef,
    enterFrom
      ? {
          x: enterFrom === "left" ? -SWAP_OFFSET : SWAP_OFFSET,
          y: 0,
          durationMs: 400,
        }
      : { y: 12, durationMs: 300 },
  );

  return (
    // A panel on the canvas, like every card of the app.
    <Box ref={rootRef} w="full">
      <Box
        bg="bg.surface"
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="2xl"
        boxShadow="shadow.card"
        p={{ base: 6, md: 8 }}
      >
        <Stack gap={isSplit ? 1.5 : 2} mb={isSplit ? 7 : 6}>
          {!isSplit && (
            <Text textStyle="label" color="text.brand">
              {t("platform.name")}
            </Text>
          )}
          <Heading as="h2" textStyle="display" color="text.primary">
            {title}
          </Heading>
          <Text color="text.secondary" fontSize="md">
            {subtitle}
          </Text>
        </Stack>
        {children}
      </Box>
    </Box>
  );
}
