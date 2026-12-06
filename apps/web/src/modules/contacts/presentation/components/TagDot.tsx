import { memo } from "react";
import { Box } from "@chakra-ui/react";
import { tagColorToken } from "@/modules/contacts/presentation/utils/tagColors";

const SIZES = { sm: "2", md: "3.5", lg: "5" } as const;

interface TagDotProps {
  color: string;
  /** 8px beside a label, 14px as the swatch of a button, 20px as a color
   *  to pick. */
  size?: "sm" | "md" | "lg";
}

/** The color of a tag: a disc. Decorative: the label says the tag. */
export const TagDot = memo(function TagDot({ color, size = "sm" }: TagDotProps) {
  return (
    <Box
      as="span"
      aria-hidden
      display="inline-block"
      flexShrink={0}
      boxSize={SIZES[size]}
      borderRadius="full"
      bg={tagColorToken(color)}
    />
  );
});
