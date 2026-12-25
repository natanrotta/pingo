import type { ReactNode } from "react";
import { Flex, Stack, Text } from "@chakra-ui/react";
import { Switch } from "@/components/ui/switch";

interface SwitchRowProps {
  label: string;
  icon?: ReactNode;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  isDisabled?: boolean;
  /** With no space around, where the container has it. */
  isFlush?: boolean;
}

/** One thing to turn on, with what it does, and its switch at the end. */
export function SwitchRow({
  label,
  icon,
  hint,
  checked,
  onChange,
  isDisabled = false,
  isFlush = false,
}: SwitchRowProps) {
  return (
    <Flex
      align="center"
      gap="3"
      px={isFlush ? "0" : "4"}
      py={isFlush ? "0" : "3"}
    >
      {icon}
      <Stack gap="0.5" flex="1" minW="0">
        <Text fontSize="sm" fontWeight="500" color="text.primary">
          {label}
        </Text>
        {hint ? (
          <Text fontSize="xs" color="text.muted">
            {hint}
          </Text>
        ) : null}
      </Stack>
      <Switch
        checked={checked}
        disabled={isDisabled}
        onCheckedChange={(details) => onChange(details.checked)}
        inputProps={{ "aria-label": label }}
      />
    </Flex>
  );
}
