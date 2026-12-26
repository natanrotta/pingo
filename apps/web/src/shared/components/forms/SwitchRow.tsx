import type { ReactNode } from "react";
import { Flex, Stack, Text } from "@chakra-ui/react";
import { Switch } from "@/components/ui/switch";

interface SwitchRowProps {
  label: string;
  icon?: ReactNode;
  variant?: "plain" | "card";
  dataCy?: string;
  hint?: string;
  size?: "sm" | "md";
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
  variant = "plain",
  dataCy,
  hint,
  size,
  checked,
  onChange,
  isDisabled = false,
  isFlush = false,
}: SwitchRowProps) {
  const card = variant === "card";
  return (
    <Flex
      align="center"
      gap={card ? "4" : "3"}
      px={isFlush ? "0" : card ? "3.5" : "4"}
      {...(card && {
        borderRadius: "lg",
        borderWidth: "1px",
        borderColor: "border.subtle",
        bg: "bg.subtle",
      })}
      py={isFlush ? "0" : "3"}
    >
      {icon}
      <Stack gap="0.5" flex="1" minW="0">
        <Text
          fontSize="sm"
          fontWeight={card ? "semibold" : "500"}
          color="text.primary"
        >
          {label}
        </Text>
        {hint ? (
          <Text fontSize="xs" color="text.muted">
            {hint}
          </Text>
        ) : null}
      </Stack>
      <Switch
        size={size}
        data-cy={dataCy}
        checked={checked}
        disabled={isDisabled}
        onCheckedChange={(details) => onChange(details.checked)}
        inputProps={{ "aria-label": label }}
      />
    </Flex>
  );
}
