import { Button, Flex, Stack, Text } from "@chakra-ui/react";

interface FailedDeliveryRowProps {
  /** What was not delivered. */
  title: string;
  /** When, how many times it was tried and why it failed. */
  summary: string;
  resendLabel: string;
  onResend: () => void;
  isResending: boolean;
  isDisabled: boolean;
  px?: string;
}

/** A delivery that was given up, to send again: one line of a `ul`. */
export function FailedDeliveryRow({
  title,
  summary,
  resendLabel,
  onResend,
  isResending,
  isDisabled,
  px,
}: FailedDeliveryRowProps) {
  return (
    <Flex
      as="li"
      align="center"
      justify="space-between"
      gap="3"
      px={px}
      py="2.5"
      borderTopWidth="1px"
      borderColor="border.subtle"
      _first={{ borderTopWidth: 0 }}
    >
      <Stack gap="0.5" minW={0}>
        <Text fontSize="sm" fontWeight="500" color="text.primary">
          {title}
        </Text>
        <Text fontSize="xs" color="text.muted">
          {summary}
        </Text>
      </Stack>
      <Button
        variant="outline"
        size="xs"
        flexShrink={0}
        loading={isResending}
        disabled={isDisabled}
        onClick={onResend}
      >
        {resendLabel}
      </Button>
    </Flex>
  );
}
