import { useAuth } from "@/modules/auth";
import { memo, useRef } from "react";
import { Box, chakra, Flex, Icon } from "@chakra-ui/react";
import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AccountMenu } from "@/app/layout/AccountMenu";
import { NavCount } from "@/shared/components/layout/NavCount";
import { UnreadDot } from "@/shared/components/layout/UnreadDot";
import {
  activeNavigationIndex,
  navigationFor,
  type NavigationCounts,
  type NavigationItem,
} from "@/app/layout/navigation";
import { useArrowKeyFocus } from "@/shared/hooks/useArrowKeyFocus";
import { useSlidingIndicator } from "@/shared/lib/motion";

const NavItemLink = chakra(Link);

interface MobileBottomNavProps {
  hasUnread: boolean;
  counts: NavigationCounts;
}

/** The rail of a narrow screen, under the panel: the same items (icons only,
 *  the names stay for screen readers) and the account menu at the end. */
export const MobileBottomNav = memo(function MobileBottomNav({
  hasUnread,
  counts,
}: MobileBottomNavProps) {
  const { t } = useTranslation("common");
  const { pathname } = useLocation();
  const navigationItems = navigationFor(useAuth().user?.active);
  const activeIndex = activeNavigationIndex(pathname, navigationItems);
  const handleKeyDown = useArrowKeyFocus("horizontal");
  const navRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  // One pill of the panel's color slides under the active item.
  useSlidingIndicator(
    navRef,
    pillRef,
    '[aria-current="page"] [data-nav-pill]',
    activeIndex,
  );

  return (
    <Flex
      align="center"
      gap={2}
      flexShrink={0}
      px={1}
      pt={2}
      pb="calc(env(safe-area-inset-bottom) + 8px)"
    >
      <Flex
        ref={navRef}
        as="nav"
        aria-label={t("layout.mainNavigation")}
        position="relative"
        flex="1"
        minW={0}
        onKeyDown={handleKeyDown}
      >
        <Box
          ref={pillRef}
          aria-hidden
          data-cy="nav-active-pill"
          position="absolute"
          top={0}
          left={0}
          h={10}
          borderRadius="full"
          bg="bg.shell"
          pointerEvents="none"
          opacity={0}
        />
        {navigationItems.map((item, index) => (
          <NavItem
            key={item.id}
            item={item}
            isActive={index === activeIndex}
            hasDot={Boolean(item.showsUnread) && hasUnread}
            count={counts[item.id] ?? 0}
          />
        ))}
      </Flex>
      <AccountMenu placement="top-end" />
    </Flex>
  );
});

interface NavItemProps {
  item: NavigationItem;
  isActive: boolean;
  hasDot: boolean;
  /** What waits behind the item; nothing is drawn at zero. */
  count: number;
}

const NavItem = memo(function NavItem({
  item,
  isActive,
  hasDot,
  count,
}: NavItemProps) {
  const { t } = useTranslation("common");
  const ItemIcon = item.icon;
  const label = t(item.labelKey);

  return (
    <NavItemLink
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
      flex="1"
      minW={0}
      display="flex"
      justifyContent="center"
      borderRadius="full"
      color={isActive ? "text.brand" : "text.rail"}
      transition="color 0.15s ease, transform 0.2s var(--chakra-easings-bounce)"
      _hover={isActive ? undefined : { color: "text.rail-hover" }}
      _active={{ transform: "scale(0.94)" }}
      _focusVisible={{
        outline: "2px solid",
        outlineColor: "border.focus",
        outlineOffset: "2px",
      }}
    >
      <Flex
        data-nav-pill=""
        position="relative"
        align="center"
        justify="center"
        w="full"
        maxW={12}
        h={10}
        borderRadius="full"
      >
        <Icon boxSize="19px" strokeWidth={1.7} position="relative">
          <ItemIcon />
        </Icon>
        {hasDot && <UnreadDot />}
        {count > 0 && <NavCount count={count} />}
      </Flex>
    </NavItemLink>
  );
});
