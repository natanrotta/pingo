import { Flex, Stack, Text } from "@chakra-ui/react";
import { Switch } from "@/components/ui/switch";

interface SwitchRowProps {
  label: string;
  hint: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  isDisabled?: boolean;
}

/** One thing to turn on, with what it does, and its switch at the end. */
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  isDisabled = false,
}: SwitchRowProps) {
  return (
    <Flex align="center" gap="3" px="4" py="3">
      <Stack gap="0.5" flex="1" minW="0">
        <Text fontSize="sm" fontWeight="500" color="text.primary">
          {label}
        </Text>
        <Text fontSize="xs" color="text.muted">
          {hint}
        </Text>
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
