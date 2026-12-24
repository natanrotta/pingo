import { useAuth } from "@/modules/auth";
import { memo } from "react";
import { Box, chakra, Flex, Icon, Separator } from "@chakra-ui/react";
import { Link, useLocation, useMatch } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Tooltip } from "@/components/ui/tooltip";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { FiSwatchBook } from "@/shared/components/icons";
import { AccountMenu } from "@/app/layout/AccountMenu";
import { BrandMark } from "@/shared/components/layout/BrandMark";
import { NavCount } from "@/shared/components/layout/NavCount";
import { UnreadDot } from "@/shared/components/layout/UnreadDot";
import {
  activeNavigationIndex,
  navigationFor,
  type NavigationCounts,
  type NavigationItem,
} from "@/app/layout/navigation";
import { RAIL_WIDTH } from "@/shared/constants/layout";
import { useArrowKeyFocus } from "@/shared/hooks/useArrowKeyFocus";

const RailLink = chakra(Link);

/** An item (44px) and the gap after it. */
const ITEM_STEP = 52;

interface AppRailProps {
  hasUnread: boolean;
  counts: NavigationCounts;
}

/**
 * The column of icons on the backdrop. The active item is a tab of the panel's
 * own color that reaches into it, and it slides to the next item instead of
 * jumping (it jumps under reduced motion). The arrows move between the items;
 * the account menu sits at the bottom.
 */
export function AppRail({ hasUnread, counts }: AppRailProps) {
  const { t } = useTranslation("common");
  const { pathname } = useLocation();
  const navigationItems = navigationFor(useAuth().user?.active);
  const activeIndex = activeNavigationIndex(pathname, navigationItems);
  const handleKeyDown = useArrowKeyFocus("vertical");

  return (
    <Flex
      position="relative"
      w={RAIL_WIDTH}
      flexShrink={0}
      direction="column"
      align="center"
    >
      <Box
        aria-hidden
        position="absolute"
        top={0}
        bottom={0}
        left="12px"
        w="52px"
        borderRadius="26px"
        bg="bg.rail"
        bgImage="linear-gradient(180deg, {colors.bg.rail-tint}, transparent 55%)"
        borderWidth="1px"
        borderColor="border.rail"
        boxShadow="shadow.rail"
      />
      <Box position="relative" mt={2}>
        <BrandMark />
      </Box>

      <Flex
        as="nav"
        aria-label={t("layout.mainNavigation")}
        position="relative"
        w="full"
        direction="column"
        align="center"
        gap={2}
        mt="26px"
        css={
          import.meta.env.DEV
            ? {
                "@media (max-height: 660px)": {
                  mt: "18px",
                  pb: "6px",
                  scrollPaddingBlock: "6px",
                  overflowY: "auto",
                  scrollbarWidth: "none",
                  "& > *": { flexShrink: 0 },
                },
              }
            : undefined
        }
        onKeyDown={handleKeyDown}
      >
        <ActiveTab index={activeIndex} />
        {navigationItems.map((item, index) => (
          <RailItem
            key={item.id}
            item={item}
            isActive={index === activeIndex}
            hasDot={Boolean(item.showsUnread) && hasUnread}
            count={counts[item.id] ?? 0}
          />
        ))}
        {import.meta.env.DEV && (
          <>
            {navigationItems.length > 0 && (
              <Separator w="28px" my={1} borderColor="border.rail-strong" />
            )}
            <StyleguideShortcut />
          </>
        )}
      </Flex>

      <Box flex="1" />
      <Box position="relative" mb={2}>
        <AccountMenu placement="right-end" />
      </Box>
    </Flex>
  );
}

function StyleguideShortcut() {
  const { t } = useTranslation("common");
  const label = t("nav.styleguide");
  const active = useMatch(`${ROUTE_PATHS.styleguide}/*`);

  return (
    <Tooltip
      content={label}
      positioning={{ placement: "right" }}
      openDelay={200}
    >
      <RailLink
        to={ROUTE_PATHS.styleguide}
        data-cy="nav-styleguide"
        aria-current={active ? "page" : undefined}
        aria-label={label}
        display="grid"
        placeItems="center"
        boxSize="44px"
        borderRadius="14px"
        color="text.onBrand"
        _focusVisible={{ outline: "2px solid", outlineColor: "border.focus" }}
        _motionSafe={{
          "& > svg": { transition: "transform 0.2s ease" },
          _hover: {
            "& > svg": { transform: "translateY(-2px) rotate(-6deg)" },
          },
          _active: { "& > svg": { transform: "scale(0.94)" } },
        }}
      >
        <Icon
          as={FiSwatchBook}
          boxSize="34px"
          p="7px"
          strokeWidth={1.9}
          borderRadius="10px"
          bgImage="linear-gradient(135deg, {colors.bg.brand.from}, {colors.agent.6} 50%, {colors.agent.1})"
          boxShadow="inset 0 1px 0 {colors.bg.brand.sheen}"
          outline={active ? "2px solid" : undefined}
          outlineOffset="2px"
        />
      </RailLink>
    </Tooltip>
  );
}

interface RailItemProps {
  item: NavigationItem;
  isActive: boolean;
  hasDot: boolean;
  /** What waits behind the item; nothing is drawn at zero. */
  count: number;
}

const RailItem = memo(function RailItem({
  item,
  isActive,
  hasDot,
  count,
}: RailItemProps) {
  const { t } = useTranslation("common");
  const ItemIcon = item.icon;
  const label = t(item.labelKey);

  return (
    // Around the link, so the name also shows on keyboard focus.
    <Tooltip
      content={label}
      positioning={{ placement: "right" }}
      openDelay={200}
    >
      <RailLink
        to={item.to}
        aria-current={isActive ? "page" : undefined}
        aria-label={
          hasDot
            ? t("nav.withUnread", { label })
            : count > 0
              ? t("nav.withPending", { label, count })
              : label
        }
        data-cy={`nav-${item.id}`}
        position="relative"
        zIndex={1}
        display="inline-flex"
        alignItems="center"
        justifyContent="center"
        boxSize="44px"
        borderRadius="full"
        color={isActive ? "text.brand" : "text.rail"}
        transition="color 0.25s ease, background-color 0.2s ease, transform 0.25s var(--chakra-easings-bounce)"
        // The glyph grows a little under the pointer and the item sinks on a
        // press, both with a small bounce.
        css={{
          "& > svg": {
            transition: "transform 0.35s var(--chakra-easings-bounce)",
          },
        }}
        _hover={
          isActive
            ? undefined
            : {
                color: "text.rail-hover",
                bg: "bg.rail-hover",
                "& > svg": { transform: "scale(1.1)" },
              }
        }
        _active={{ transform: "scale(0.9)" }}
        _focusVisible={{
          outline: "2px solid",
          outlineColor: "border.focus",
          outlineOffset: "2px",
        }}
      >
        <Icon boxSize="19px" strokeWidth={1.7}>
          <ItemIcon />
        </Icon>
        {hasDot && <UnreadDot />}
        {count > 0 && <NavCount count={count} />}
      </RailLink>
    </Tooltip>
  );
});

/** The canvas-colored tab behind the active item (the tone of the open page), with the two inverted
 *  corners that join it to the panel. */
function ActiveTab({ index }: { index: number }) {
  const corner = (at: string) =>
    `radial-gradient(circle at ${at}, transparent 13.5px, var(--page-surface) 14px)`;

  return (
    <Box
      aria-hidden
      data-cy="nav-active-tab"
      position="absolute"
      left="16px"
      right="-1px"
      h="44px"
      top={0}
      // `transform`, not `top`: the slide runs on the compositor.
      transform={`translateY(${Math.max(index, 0) * ITEM_STEP}px)`}
      opacity={index >= 0 ? 1 : 0}
      borderStartRadius="22px"
      bg="var(--page-surface)"
      pointerEvents="none"
      transition="transform 0.55s var(--chakra-easings-glide), opacity 0.25s ease"
      _motionReduce={{ transition: "none" }}
      _before={{
        content: '""',
        position: "absolute",
        right: 0,
        top: "-14px",
        boxSize: "14px",
        backgroundImage: corner("0 0"),
      }}
      _after={{
        content: '""',
        position: "absolute",
        right: 0,
        bottom: "-14px",
        boxSize: "14px",
        backgroundImage: corner("0 100%"),
      }}
    />
  );
}
