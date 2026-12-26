import { Flex } from "@chakra-ui/react";
import { tagTint } from "@/modules/contacts";
import type { PipelineGroup } from "../../domain/entities/Pipeline";

interface GroupTileProps {
  group: Pick<PipelineGroup, "emoji" | "color">;
  size: "sm" | "md" | "lg";
}

export function GroupTile({ group, size }: GroupTileProps) {
  return (
    <Flex
      as="span"
      aria-hidden
      align="center"
      justify="center"
      flexShrink={0}
      boxSize={{ sm: "6", md: "7", lg: "8" }[size]}
      borderRadius={size === "lg" ? "lg" : "md"}
      bg={tagTint(group.color)}
      borderWidth={size === "lg" ? "1px" : undefined}
      borderColor="border.subtle"
      fontSize={size === "sm" ? "xs" : "sm"}
      lineHeight="1"
    >
      {group.emoji}
    </Flex>
  );
}
