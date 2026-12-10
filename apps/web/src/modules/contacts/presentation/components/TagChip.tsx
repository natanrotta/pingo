import { memo, type ReactNode } from "react";
import { chakra, Flex } from "@chakra-ui/react";
import { TagDot } from "@/modules/contacts/presentation/components/TagDot";
import {
  tagInk,
  tagTint,
} from "@/modules/contacts/presentation/utils/tagColors";

interface TagChipProps {
  label: ReactNode;
  color: string;
  /** A trailing control (the × of a chosen tag). */
  children?: ReactNode;
}

/** A tag as a chip washed in its own color, its dot and its label in it. Where a
 *  tag is picked (the select, the filter, the preview of a new one). */
export const TagChip = memo(function TagChip({
  label,
  color,
  children,
}: TagChipProps) {
  return (
    <Flex
      as="span"
      data-cy="tag-chip"
      display="inline-flex"
      align="center"
      gap="1.5"
      h="5"
      pl="2"
      pr={children ? "0.5" : "2"}
      minW={0}
      maxW="full"
      borderRadius="full"
      bg={tagTint(color)}
      color={tagInk(color)}
      fontWeight="medium"
      textStyle="tag"
      whiteSpace="nowrap"
    >
      <TagDot color={color} />
      <chakra.span overflow="hidden" textOverflow="ellipsis">
        {label}
      </chakra.span>
      {children}
    </Flex>
  );
});
