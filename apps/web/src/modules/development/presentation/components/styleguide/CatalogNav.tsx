import { useGuideGroup } from "../../hooks/useGuideGroup";
import { memo, useCallback, useRef, useState, type RefObject } from "react";
import { Box, Flex, Icon, Image, Kbd, Text, chakra } from "@chakra-ui/react";
import { Link, useNavigate } from "react-router-dom";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { ROUTE_PATHS } from "@/app/router/RoutePaths";
import {
  FiMessageCircle,
  FiInfo,
  FiChevronDown,
  FiChevronRight,
  FiCompass,
  FiDatabase,
  FiEdit2,
  FiGrid,
  FiLayoutTemplate,
  FiMousePointer,
  FiPackage,
  type IconType,
} from "@/shared/components/icons";
import {
  componentCount,
  firstPage,
  useCatalog,
  type sections,
} from "../../hooks/useCatalog";
import { useGuideText } from "../../hooks/useGuideText";

const icons: Record<string, IconType> = {
  fundamentos: FiGrid,
  acoes: FiMousePointer,
  formularios: FiEdit2,
  feedback: FiInfo,
  navegacao: FiCompass,
  layout: FiLayoutTemplate,
  dados: FiDatabase,
  sobreposicoes: FiPackage,
  conversas: FiMessageCircle,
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
        fontSize="md"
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
                fontSize="md"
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
                  {item.title}
                </Link>
              </chakra.a>
            );
          })}
        </Box>
      )}
    </Box>
  );
});

export function CatalogNav({ active, inputRef, onSelect }: SidebarProps) {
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
      <Flex gap={3} align="center" px={5} h={20} flexShrink={0}>
        <Link to={firstPage} onClick={select}>
          <Image src="/pingo-icon.svg" alt="Pingo" boxSize={9} />
        </Link>
        <Box>
          <Text fontSize="lg" fontWeight="semibold">
            Pingo
          </Text>
          <Text color="text.muted" fontSize="xs">
            Style guide
          </Text>
        </Box>
      </Flex>
      <Box px={4} pb={4}>
        <FilterBar
          inputRef={inputRef}
          searchValue={search}
          onSearchChange={(value) => {
            setSearch(value);
            if (nav.current) nav.current.scrollTop = 0;
          }}
          searchPlaceholder={t("search")}
          shortcut={<Kbd hideBelow="lg">/</Kbd>}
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
        <Icon as={FiPackage} boxSize={4} />
        {t("count", { count: componentCount })}
        <chakra.a asChild ms="auto" color="text.brand">
          <Link to={ROUTE_PATHS.styleguide + "/galeria"}>{t("gallery")}</Link>
        </chakra.a>
      </Flex>
    </Flex>
  );
}
