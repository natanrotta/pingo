import { memo, useLayoutEffect, useRef, type ReactNode } from "react";
import {
  Box,
  Button,
  Flex,
  Heading,
  IconButton,
  Link,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { FiChevronLeft, FiPlus } from "@/shared/components/icons";
import type { IconType } from "@/shared/components/icons";
import {
  PAGE_GUTTER_TOP,
  PAGE_GUTTER_TOP_BLEED,
  PAGE_GUTTER_X,
  PAGE_GUTTER_X_BLEED,
} from "@/shared/constants/layout";
import { PageIconTile } from "@/shared/components/ui/PageIconTile";
import {
  EASE,
  MOTION,
  cancelAll,
  playCascade,
  playComposite,
} from "@/shared/lib/motion";

interface PageHeaderAction {
  label: string;
  onClick: () => void;
  icon?: IconType;
}

interface PageHeaderProps {
  title: string;
  /** The page's glyph, on a small tile before the title. A page with a
   *  `parent` has the way back there instead. */
  icon?: IconType;
  /** The page above this one: a back button and a breadcrumb link before the
   *  title ("‹  Dispositivos / …"). */
  parent?: { label: string; to: string };
  /** Something of the page's own just before the title, like the logo of
   *  what the page is about. */
  leading?: ReactNode;
  /** A word right after the title, on its line: the state of what the page
   *  is about. */
  titleAfter?: ReactNode;
  /** One line under the title. */
  description?: string;
  count?: number;
  countLabel?: string;
  primaryAction?: PageHeaderAction;
  actions?: ReactNode;
}

/**
 * The band across the top of every page (`.hdr`): icon tile, optional
 * breadcrumb, the title over its description, and the actions, closed by a
 * hairline. It bleeds to the panel's edges and stays put while the page
 * scrolls under it.
 *
 * Entering a page: the tile pops in with a small overshoot, then the title
 * block and the actions rise in, one after the other (all in by ~340ms). A tab
 * change inside the page keeps the header mounted, so it does not replay.
 */
function PageHeaderComponent({
  title,
  icon: PageIcon,
  parent,
  leading,
  titleAfter,
  description,
  count,
  countLabel,
  primaryAction,
  actions,
}: PageHeaderProps) {
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const tile = root.querySelector("[data-cy='page-icon-tile']");
    const animations = [
      ...(tile
        ? playComposite(
            tile,
            { scale: 0.6, rotate: -8, opacity: 0 },
            { scale: 1, rotate: 0, opacity: 1 },
            { durationMs: 420, easing: EASE.bounce },
          )
        : []),
      ...playCascade(root.querySelectorAll(":scope > [data-enter]"), {
        y: 4,
        durationMs: 260,
        delayMs: MOTION.stagger,
      }),
    ];
    return () => cancelAll(animations);
  }, []);

  // The page's container learns how tall the header is (`--page-header-h`),
  // so what sticks below it (a side nav) knows where to stop.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const page = root?.parentElement;
    if (!root || !page || typeof ResizeObserver === "undefined") return;
    const publish = () =>
      page.style.setProperty(
        "--page-header-h",
        `${root.getBoundingClientRect().height}px`,
      );
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(root);
    return () => {
      observer.disconnect();
      page.style.removeProperty("--page-header-h");
    };
  }, []);

  return (
    <Flex
      ref={rootRef}
      align="center"
      wrap={{ base: "wrap", md: "nowrap" }}
      columnGap="2.5"
      rowGap={3}
      minH={{ base: "60px", md: "64px" }}
      mx={PAGE_GUTTER_X_BLEED}
      mt={PAGE_GUTTER_TOP_BLEED}
      mb={PAGE_GUTTER_TOP}
      px={PAGE_GUTTER_X}
      pt={{ base: 2.5, md: 3 }}
      pb={{ base: 2.5, md: 2 }}
      position="sticky"
      top={0}
      zIndex={3}
      bg="bg.shell"
      borderBottomWidth="1px"
      borderColor="border.subtle"
      data-cy="page-header"
    >
      <Flex data-enter="" align="center" gap="2.5" minW={0} flex="1">
        {parent ? (
          <ParentCrumb parent={parent} />
        ) : PageIcon ? (
          <PageIconTile icon={PageIcon} />
        ) : null}

        {leading}

        <Flex direction="column" minW={0} lineHeight="1.3">
          <Flex align="baseline" gap={2} minW={0}>
            <Heading
              as="h1"
              textStyle="title"
              color="text.primary"
              truncate
              title={title}
            >
              {title}
            </Heading>
            {titleAfter}
            {count !== undefined && (
              <Text fontSize="sm" color="text.muted" whiteSpace="nowrap">
                {count} {countLabel}
              </Text>
            )}
          </Flex>
          {description && (
            <Text
              textStyle="subtitle"
              lineHeight="1.3"
              color="text.muted"
              truncate
              title={description}
            >
              {description}
            </Text>
          )}
        </Flex>
      </Flex>

      {(primaryAction || actions) && (
        <Flex data-enter="" align="center" gap={2} flexShrink={0} wrap="wrap">
          {actions}
          {primaryAction && <PrimaryAction action={primaryAction} />}
        </Flex>
      )}
    </Flex>
  );
}

/** The way back: a chevron button and the parent's name, then a slash. A phone
 *  keeps only the chevron, so the title has room. */
function ParentCrumb({ parent }: { parent: { label: string; to: string } }) {
  const { t } = useTranslation("common");
  return (
    <Flex align="center" gap="2" flexShrink={0} color="text.muted">
      <IconButton
        asChild
        variant="ghost"
        size="sm"
        aria-label={t("actions.back")}
        color="text.secondary"
        data-cy="page-header-back"
      >
        <RouterLink to={parent.to}>
          <FiChevronLeft />
        </RouterLink>
      </IconButton>
      <Link
        asChild
        hideBelow="md"
        fontSize="sm"
        color="text.muted"
        _hover={{ color: "text.primary" }}
      >
        <RouterLink to={parent.to}>{parent.label}</RouterLink>
      </Link>
      <Text
        as="span"
        aria-hidden
        hideBelow="md"
        color="border.strong"
        fontSize="sm"
      >
        /
      </Text>
    </Flex>
  );
}

/** Split out so the caller's icon can be bound to a capitalized local: JSX
 *  resolves a lowercase tag to an intrinsic element. */
function PrimaryAction({ action }: { action: PageHeaderAction }) {
  const ActionIcon = action.icon ?? FiPlus;
  return (
    <Button onClick={action.onClick} data-cy="page-header-primary-action">
      <Box asChild boxSize={4}>
        <ActionIcon />
      </Box>
      {action.label}
    </Button>
  );
}

export const PageHeader = memo(PageHeaderComponent);
