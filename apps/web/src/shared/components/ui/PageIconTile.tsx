import { memo } from "react";
import { Flex, Icon } from "@chakra-ui/react";
import type { IconType } from "@/shared/components/icons";

interface PageIconTileProps {
  icon: IconType;
}

/** The page's glyph on the electric-blue tile before a page title: a vertical
 *  blue gradient with a soft reflection at the top left and a blue glow.
 *  Every page uses the same tile, so the title says which page it is. Now
 *  and then a streak of light crosses it and the glyph floats a hair; both
 *  stop under reduced motion.
 *  Decorative: the title says it in words. */
export const PageIconTile = memo(function PageIconTile({
  icon: TileIcon,
}: PageIconTileProps) {
  return (
    <Flex
      aria-hidden
      data-cy="page-icon-tile"
      position="relative"
      overflow="hidden"
      align="center"
      justify="center"
      boxSize={9}
      flexShrink={0}
      me="0.5"
      borderRadius="10px"
      bg="bg.brand.solid"
      bgImage="radial-gradient(120% 90% at 28% 0%, {colors.bg.brand.sheen}, transparent 58%), linear-gradient(180deg, {colors.bg.brand.from} 0%, {colors.bg.brand.solid} 58%, {colors.bg.brand.to} 100%)"
      boxShadow="shadow.tile"
      color="text.onBrand"
      _before={{
        content: '""',
        position: "absolute",
        top: 0,
        bottom: 0,
        left: 0,
        w: "45%",
        bgImage:
          "linear-gradient(100deg, transparent, {colors.bg.brand.sheen}, transparent)",
        transform: "translateX(-140%) skewX(-18deg)",
        animation: "pingo-tile-shine 4.5s ease-in-out infinite",
        pointerEvents: "none",
        _motionReduce: { animation: "none", display: "none" },
      }}
    >
      <Icon
        boxSize="17px"
        strokeWidth={1.9}
        position="relative"
        animation="pingo-tile-float 3.2s ease-in-out infinite"
        _motionReduce={{ animation: "none" }}
      >
        <TileIcon />
      </Icon>
    </Flex>
  );
});
