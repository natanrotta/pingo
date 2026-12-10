import type { ReactNode } from "react";
import { Box, Text } from "@chakra-ui/react";

interface SettingsSectionProps {
  title: string;
  description: string;
  /** Under the description: what acts on the whole section. */
  actions?: ReactNode;
  children: ReactNode;
  /** The last of a panel has no line under it. */
  isLast?: boolean;
}

/**
 * A row of a Configurações panel: its title and the line that explains it on
 * the left, what it holds on the right (one under the other on a narrow
 * screen), with a hairline before the next one.
 */
export function SettingsSection({
  title,
  description,
  actions,
  children,
  isLast = false,
}: SettingsSectionProps) {
  return (
    <Box
      as="section"
      display="grid"
      gridTemplateColumns={{
        base: "minmax(0, 1fr)",
        lg: "minmax(0, 1fr) minmax(0, 1.25fr)",
      }}
      columnGap="12"
      rowGap="4"
      px={{ base: 5, md: 8 }}
      py="7"
      borderBottomWidth={isLast ? 0 : "1px"}
      borderColor="border.subtle"
    >
      <Box minW={0}>
        <Text as="h3" textStyle="sectionTitle" color="text.primary">
          {title}
        </Text>
        <Text fontSize="sm" color="text.muted" mt="1" maxW="44ch">
          {description}
        </Text>
        {actions ? <Box mt="3">{actions}</Box> : null}
      </Box>
      <Box minW={0}>{children}</Box>
    </Box>
  );
}
