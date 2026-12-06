import { memo } from "react";
import { Flex, Icon } from "@chakra-ui/react";
import type { IconType } from "@/shared/components/icons";

/** The color of a page's tile: one per area of the app, so each page is
 *  recognized at a glance. */
export type PageAccent =
  | "blue"
  | "purple"
  | "green"
  | "pink"
  | "orange"
  | "teal"
  | "gray";

interface PageIconTileProps {
  icon: IconType;
  accent?: PageAccent;
}

/** The rounded, tinted tile with the page's glyph before a page title.
 *  Decorative: the title says it in words. */
export const PageIconTile = memo(function PageIconTile({
  icon: TileIcon,
  accent = "gray",
}: PageIconTileProps) {
  return (
    <Flex
      aria-hidden
      data-accent={accent}
      colorPalette={accent}
      align="center"
      justify="center"
      boxSize={9}
      flexShrink={0}
      me="0.5"
      borderRadius="lg"
      bgGradient="to-b"
      gradientFrom="colorPalette.subtle"
      gradientTo="colorPalette.muted"
      boxShadow="inset 0 0 0 1px {colors.colorPalette.muted}, 0 1px 2px {colors.colorPalette.subtle}"
      color="colorPalette.fg"
    >
      <Icon boxSize="17px" strokeWidth={1.8}>
        <TileIcon />
      </Icon>
    </Flex>
  );
});
