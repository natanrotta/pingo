import { Text, type TextProps } from "@chakra-ui/react";

/** For composite fields without a Field root. Standard inputs use Field.ErrorText. */
export function FieldError(props: Omit<TextProps, "role" | "color">) {
  return <Text fontSize="xs" {...props} role="alert" color="status.error.fg" />;
}
