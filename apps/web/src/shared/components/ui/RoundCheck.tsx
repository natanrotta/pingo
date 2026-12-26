import { memo } from "react";
import { Flex, Icon } from "@chakra-ui/react";
import { FiCheck } from "@/shared/components/icons";

/** The selectable row owns focus, keyboard handling and aria-checked. */
export const RoundCheck = memo(function RoundCheck({
  checked,
  size = "sm",
}: {
  checked: boolean;
  size?: "sm" | "md";
}) {
  const large = size === "md";
  return (
    <Flex
      as="span"
      aria-hidden
      align="center"
      justify="center"
      flexShrink={0}
      boxSize={large ? "6" : "5"}
      borderRadius="full"
      borderWidth="1.5px"
      borderColor={
        checked
          ? large
            ? "bg.brand.solid"
            : "border.brand"
          : large
            ? "border.strong"
            : "border.default"
      }
      bg={checked ? "bg.brand.solid" : "bg.surface"}
      color="text.onBrand"
      transition="background-color 0.15s, border-color 0.15s"
    >
      {checked &&
        (large ? (
          <FiCheck size={13} strokeWidth={3} />
        ) : (
          <Icon boxSize="3">
            <FiCheck />
          </Icon>
        ))}
    </Flex>
  );
});
