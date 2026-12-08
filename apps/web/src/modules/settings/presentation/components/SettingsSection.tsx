import type { ReactNode } from "react";
import { Box, Flex, Text } from "@chakra-ui/react";

interface SettingsSectionProps {
  title: string;
  description: string;
  /** Beside the title: what acts on the whole section. */
  actions?: ReactNode;
  children: ReactNode;
  /** The last of a panel has no line under it. */
  isLast?: boolean;
}

/** A section of a Configurações panel (`.ss`): its title, the line that
 *  explains it and what it holds, with a hairline before the next one. */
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
      px="5"
      pt="18px"
      pb="22px"
      borderBottomWidth={isLast ? 0 : "1px"}
      borderColor="border.subtle"
    >
      <Flex align="flex-start" gap="3" mb="3.5">
        <Box flex="1" minW={0}>
          <Text as="h3" textStyle="sectionTitle" color="text.primary">
            {title}
          </Text>
          <Text fontSize="xs" color="text.muted" mt="0.5">
            {description}
          </Text>
        </Box>
        {actions}
      </Flex>
      {children}
    </Box>
  );
}
