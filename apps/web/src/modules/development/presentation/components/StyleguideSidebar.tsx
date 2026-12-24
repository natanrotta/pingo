import { useGuideGroup } from "../hooks/useGuideGroup";
import { memo, useCallback, useRef, useState, type RefObject } from "react";
import { Box, Input, Flex, Icon, Kbd, Text, chakra } from "@chakra-ui/react";
import { BrandMark } from "@/shared/components/layout/BrandMark";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import { Link, useNavigate } from "react-router-dom";
import {
  FiActivity,
  FiMessageCircle,
  FiInfo,
  FiChevronDown,
  FiChevronRight,
  FiMapPin,
  FiList,
  FiEdit2,
  FiGrid,
  FiImage,
  FiLayoutTemplate,
  FiPlay,
  FiShapes,
  type IconType,
} from "@/shared/components/icons";
import { componentCount, useCatalog, type sections } from "../hooks/useCatalog";
import { useGuideText } from "../hooks/useGuideText";

const icons: Record<string, IconType> = {
  foundations: FiGrid,
  actions: FiPlay,
  forms: FiEdit2,
  feedback: FiInfo,
  navigation: FiMapPin,
  layout: FiLayoutTemplate,
  data: FiList,
  overlays: FiShapes,
  media: FiImage,
  chat: FiMessageCircle,
  motion: FiActivity,
};

interface SidebarProps {
  active: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onSelect: () => void;
}

const Group = memo(function Group({
  section,
  active,
  onSelect,
  searching,
}: Pick<SidebarProps, "active" | "onSelect"> & {
  section: (typeof sections)[number];
  searching: boolean;
}) {
  const current = section.items.some((item) => item.to === active);
  const { expanded, setExpanded, selected } = useGuideGroup(
    active,
    current,
    searching,
  );
  const open = expanded || searching;
  return (
    <Box>
      <chakra.button
        type="button"
        w="full"
        display="flex"
        alignItems="center"
        gap={2.5}
        px={3}
        minH={{ base: 11, lg: 10 }}
        color={current ? "text.primary" : "text.secondary"}
        fontWeight="medium"
        fontSize="sm"
        borderRadius="md"
        _hover={{ bg: "bg.hover" }}
        aria-expanded={open}
        disabled={searching}
        onClick={() => setExpanded(!expanded)}
      >
        <Icon
          as={icons[section.group]}
          boxSize={4}
          color={current ? "text.brand" : "text.muted"}
        />
        {section.label}
        <Text
          as="span"
          ms="auto"
          color="text.muted"
          fontWeight="normal"
          fontSize="xs"
        >
          {section.items.length}
        </Text>
        {!searching && (
          <Icon
            as={open ? FiChevronDown : FiChevronRight}
            boxSize={3.5}
            color="text.muted"
          />
        )}
      </chakra.button>
      {open && (
        <Box
          ms={5}
          ps={2.5}
          borderStartWidth="1px"
          borderColor="border.default"
          mb={2}
        >
          {section.items.map((item) => {
            const isActive = item.to === active;
            return (
              <chakra.a
                key={item.to}
                asChild
                display="flex"
                alignItems="center"
                minH={{ base: 11, lg: 9 }}
                py={1}
                px={3}
                my={0.5}
                borderRadius="md"
                fontSize="sm"
                fontWeight={isActive ? "semibold" : "normal"}
                bg={isActive ? "bg.brand.subtle" : undefined}
                color={isActive ? "text.brand" : "text.secondary"}
                _hover={{ bg: isActive ? "bg.brand.subtle" : "bg.hover" }}
              >
                <Link
                  ref={isActive ? selected : undefined}
                  to={item.to}
                  aria-current={isActive ? "page" : undefined}
                  onClick={onSelect}
                >
                  {item.name}
                </Link>
              </chakra.a>
            );
          })}
        </Box>
      )}
    </Box>
  );
});

export function StyleguideSidebar({
  active,
  inputRef,
  onSelect,
}: SidebarProps) {
  const t = useGuideText();
  const [search, setSearch] = useState("");
  const results = useCatalog(search);
  const navigate = useNavigate();
  const nav = useRef<HTMLDivElement>(null);
  const searching = !!search.trim();
  const select = useCallback(() => {
    setSearch("");
    onSelect();
  }, [onSelect]);
  return (
    <Flex direction="column" h="full" minH={0} bg="bg.subtle">
      <Flex
        asChild
        gap={3}
        align="center"
        mx={5}
        h={20}
        w="fit-content"
        flexShrink={0}
      >
        <Link to="/" aria-label={t("back")} title={t("back")}>
          <BrandMark decorative />
          <Box>
            <Text fontSize="md" fontWeight="semibold">
              Pingo
            </Text>
            <Text color="text.muted" fontSize="xs">
              Style guide
            </Text>
          </Box>
        </Link>
      </Flex>
      <Box px={4} pb={4} position="relative">
        <Input
          type="search"
          ref={inputRef}
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            if (nav.current) nav.current.scrollTop = 0;
          }}
          placeholder={t("search")}
          aria-label={t("search")}
          bg="bg.surface"
          onKeyDown={(event) => {
            if (event.key === "Escape" && search) {
              event.stopPropagation();
              setSearch("");
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              nav.current?.querySelector("a")?.focus();
            }
            if (event.key === "Enter" && results.length) {
              navigate(results[0].items[0].to);
              select();
            }
          }}
        />
        {!search && (
          <Kbd
            hideBelow="lg"
            position="absolute"
            right={6}
            top={2}
            pointerEvents="none"
          >
            /
          </Kbd>
        )}
      </Box>
      <Box
        as="nav"
        ref={nav}
        aria-label={t("library")}
        flex={1}
        overflowY="auto"
        px={3}
        pb={6}
        onKeyDown={(event) => {
          if (
            !["ArrowDown", "ArrowUp"].includes(event.key) ||
            !(event.target instanceof HTMLAnchorElement)
          )
            return;
          event.preventDefault();
          const links = Array.from(event.currentTarget.querySelectorAll("a"));
          const index =
            links.indexOf(event.target) + (event.key === "ArrowUp" ? -1 : 1);
          if (index < 0) inputRef.current?.focus();
          else links[index]?.focus();
        }}
      >
        {results.map((section) => (
          <Group
            key={section.group}
            section={section}
            searching={searching}
            active={active}
            onSelect={select}
          />
        ))}
        {!results.length && (
          <Box role="status" textAlign="center" py={6}>
            <Text color="text.muted" mb={2}>
              {t("empty")}
            </Text>
            <chakra.button
              color="text.brand"
              onClick={() => {
                setSearch("");
                inputRef.current?.focus();
              }}
            >
              {t("clear")}
            </chakra.button>
          </Box>
        )}
      </Box>
      <Flex
        align="center"
        gap={2}
        px={5}
        py={4}
        fontSize="xs"
        color="text.muted"
        borderTopWidth="1px"
        borderColor="border.default"
      >
        <Icon as={FiShapes} boxSize={4} />
        {t("count", { count: componentCount })}
        <chakra.a asChild ms="auto" color="text.link">
          <Link to={ROUTE_PATHS.styleguide + "/gallery"}>{t("gallery")}</Link>
        </chakra.a>
      </Flex>
    </Flex>
  );
}
