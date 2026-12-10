import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import {
  Box,
  chakra,
  Flex,
  Icon,
  Spinner,
  Stack,
  Text,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  FiCheck,
  FiChevronDown,
  FiPlus,
  FiSearch,
} from "@/shared/components/icons";

export interface SearchSelectProps<T> {
  label: string;
  /** What the field says with nothing chosen. */
  placeholder: string;
  searchPlaceholder: string;
  /** What the field shows closed: the choice (or the chips of the choices);
   *  `null` shows the placeholder. */
  value: ReactNode | null;
  /** The search typed; the caller asks the server with it (debounced). */
  search: string;
  onSearchChange: (search: string) => void;
  /** The options read so far, page after page. */
  items: T[];
  getKey: (item: T) => string;
  /** The option's content: a name and, under it, a line that says more. */
  renderItem: (item: T) => ReactNode;
  isSelected: (item: T) => boolean;
  /** One choice closes the list; several (`isMultiple`) keep it open. */
  onSelect: (item: T) => void;
  isMultiple?: boolean;
  /** The first page is on its way. */
  isLoading?: boolean;
  /** There is a next page, asked for as the end of the list comes into view. */
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  /** "Novo motivo": the footer that makes a new option from a name. Without
   *  `onCreate` there is no footer. */
  createLabel?: string;
  /** Makes the option named and picks it. */
  onCreate?: (label: string) => Promise<unknown> | void;
  isCreating?: boolean;
  /** A label typed that an option already has: not offered to make again. */
  hasLabel?: (label: string) => boolean;
  emptyText: string;
  isInvalid?: boolean;
  isDisabled?: boolean;
  /** The list opened or closed: the caller reads the options only when open. */
  onOpenChange?: (open: boolean) => void;
  "data-cy"?: string;
}

/**
 * A field that opens a list to pick from: searched on the server, read 20 at a
 * time as it scrolls, and with a footer to make a new option on the spot (the
 * search typed becomes its name, or a name is typed in the footer itself).
 */
export function SearchSelect<T>({
  label,
  placeholder,
  searchPlaceholder,
  value,
  search,
  onSearchChange,
  items,
  getKey,
  renderItem,
  isSelected,
  onSelect,
  isMultiple = false,
  isLoading = false,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  createLabel,
  onCreate,
  isCreating = false,
  hasLabel,
  emptyText,
  isInvalid = false,
  isDisabled = false,
  onOpenChange,
  "data-cy": dataCy,
}: SearchSelectProps<T>) {
  const { t } = useTranslation("common");
  const labelId = useId();
  const [open, setOpen] = useState(false);
  /** The footer turned into a field for the new option's name. */
  const [naming, setNaming] = useState<string | null>(null);
  const typed = search.trim();
  const offersTyped =
    Boolean(onCreate) && typed !== "" && !(hasLabel?.(typed) ?? false);

  const changeOpen = (next: boolean) => {
    setOpen(next);
    onOpenChange?.(next);
    if (!next) {
      onSearchChange("");
      setNaming(null);
    }
  };

  const create = async (name: string) => {
    const label = name.trim();
    if (!label || !onCreate || isCreating) return;
    await onCreate(label);
    setNaming(null);
    if (isMultiple) onSearchChange("");
    else changeOpen(false);
  };

  const onNamingKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void create(naming ?? "");
    } else if (event.key === "Escape") {
      event.stopPropagation();
      setNaming(null);
    }
  };

  return (
    <Stack gap="1.5" minW={0}>
      <Text
        id={labelId}
        fontSize="sm"
        fontWeight="medium"
        color="text.secondary"
      >
        {label}
      </Text>
      <PopoverRoot
        open={open}
        onOpenChange={({ open: next }) => changeOpen(next)}
        // Inside a modal or a drawer (their focus trap): in place, and fixed
        // so their scroll does not clip it.
        positioning={{
          placement: "bottom-start",
          gutter: 6,
          sameWidth: true,
          strategy: "fixed",
        }}
        initialFocusEl={() =>
          document.querySelector<HTMLInputElement>(
            `[data-search-of="${labelId}"]`,
          )
        }
        lazyMount
        unmountOnExit
      >
        <PopoverTrigger asChild>
          <chakra.button
            type="button"
            aria-haspopup="listbox"
            aria-labelledby={labelId}
            aria-invalid={isInvalid || undefined}
            disabled={isDisabled}
            display="flex"
            alignItems="center"
            gap="2.5"
            w="full"
            minH="11"
            px="3"
            py="1.5"
            textAlign="start"
            borderRadius="xl"
            borderWidth="1px"
            borderColor={isInvalid ? "status.error.fg" : "border.default"}
            bg="bg.surface"
            transition="border-color 0.15s, box-shadow 0.15s"
            _hover={{ borderColor: "border.strong" }}
            _expanded={{
              borderColor: "border.strong",
              boxShadow: "0 0 0 3px {colors.border.subtle}",
            }}
            _disabled={{ opacity: 0.6, cursor: "not-allowed" }}
            _focusVisible={{
              outline: "2px solid",
              outlineColor: "border.focus",
              outlineOffset: "1px",
            }}
            data-cy={dataCy}
          >
            <Flex flex="1" minW={0} align="center" gap="1.5" wrap="wrap">
              {value ?? (
                <Text fontSize="sm" color="text.muted" truncate>
                  {placeholder}
                </Text>
              )}
            </Flex>
            <Icon boxSize="4" color="text.muted" aria-hidden>
              <FiChevronDown />
            </Icon>
          </chakra.button>
        </PopoverTrigger>
        <PopoverContent
          portalled={false}
          w="var(--reference-width)"
          p="0"
          overflow="hidden"
          borderRadius="xl"
        >
          <Flex
            as="label"
            align="center"
            gap="2.5"
            px="3.5"
            h="12"
            borderBottomWidth="1px"
            borderColor="border.subtle"
            cursor="text"
          >
            <Icon boxSize="4" color="text.muted" aria-hidden>
              <FiSearch />
            </Icon>
            <chakra.input
              data-search-of={labelId}
              aria-label={searchPlaceholder}
              placeholder={searchPlaceholder}
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              flex="1"
              minW={0}
              bg="transparent"
              fontSize="sm"
              color="text.primary"
              outline="none"
              _placeholder={{ color: "text.muted" }}
              autoComplete="off"
            />
          </Flex>
          <Stack
            role="listbox"
            aria-labelledby={labelId}
            aria-multiselectable={isMultiple || undefined}
            gap="0.5"
            p="1.5"
            minH="20"
            maxH="264px"
            overflowY="auto"
          >
            {isLoading ? (
              <Flex justify="center" align="center" flex="1" minH="16">
                <Spinner size="sm" color="text.muted" />
              </Flex>
            ) : items.length === 0 ? (
              <Flex justify="center" align="center" flex="1" minH="16" px="3">
                <Text fontSize="sm" color="text.muted" textAlign="center">
                  {emptyText}
                </Text>
              </Flex>
            ) : (
              items.map((item) => {
                const selected = isSelected(item);
                return (
                  <chakra.button
                    key={getKey(item)}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    display="flex"
                    alignItems="center"
                    gap="3"
                    w="full"
                    px="3"
                    py="2"
                    borderRadius="lg"
                    textAlign="start"
                    _hover={{ bg: "bg.muted" }}
                    _focusVisible={{
                      outline: "2px solid",
                      outlineColor: "border.focus",
                      outlineOffset: "-2px",
                    }}
                    onClick={() => {
                      onSelect(item);
                      if (!isMultiple) changeOpen(false);
                    }}
                  >
                    <Flex flex="1" minW={0} align="center" gap="2.5">
                      {renderItem(item)}
                    </Flex>
                    <Icon
                      boxSize="4"
                      color="text.primary"
                      visibility={selected ? "visible" : "hidden"}
                      aria-hidden
                    >
                      <FiCheck />
                    </Icon>
                  </chakra.button>
                );
              })
            )}
            {hasMore && onLoadMore ? (
              <MoreSentinel isLoading={isLoadingMore} onLoadMore={onLoadMore} />
            ) : null}
          </Stack>
          {onCreate && createLabel ? (
            <Box borderTopWidth="1px" borderColor="border.subtle" p="1.5">
              {naming !== null ? (
                <Flex align="center" gap="2" px="2" h="10">
                  <Icon boxSize="4" color="text.muted" aria-hidden>
                    <FiPlus />
                  </Icon>
                  <chakra.input
                    autoFocus
                    aria-label={createLabel}
                    placeholder={t("searchSelect.namePlaceholder")}
                    value={naming}
                    onChange={(event) => setNaming(event.target.value)}
                    onKeyDown={onNamingKey}
                    flex="1"
                    minW={0}
                    bg="transparent"
                    fontSize="sm"
                    outline="none"
                    _placeholder={{ color: "text.muted" }}
                  />
                  {isCreating ? <Spinner size="xs" color="text.muted" /> : null}
                  <chakra.button
                    type="button"
                    fontSize="xs"
                    fontWeight="semibold"
                    color="text.primary"
                    px="2"
                    h="7"
                    borderRadius="md"
                    _hover={{ bg: "bg.muted" }}
                    disabled={!naming.trim() || isCreating}
                    _disabled={{ opacity: 0.5 }}
                    onClick={() => void create(naming)}
                  >
                    {t("searchSelect.create")}
                  </chakra.button>
                </Flex>
              ) : (
                <chakra.button
                  type="button"
                  display="flex"
                  alignItems="center"
                  gap="2"
                  w="full"
                  h="10"
                  px="2.5"
                  borderRadius="lg"
                  fontSize="sm"
                  fontWeight="semibold"
                  color="text.primary"
                  textAlign="start"
                  _hover={{ bg: "bg.muted" }}
                  disabled={isCreating}
                  onClick={() =>
                    offersTyped ? void create(typed) : setNaming("")
                  }
                  data-cy="search-select-create"
                >
                  {isCreating ? <Spinner size="xs" /> : <FiPlus aria-hidden />}
                  <Text as="span" truncate>
                    {offersTyped
                      ? t("searchSelect.createNamed", { label: typed })
                      : createLabel}
                  </Text>
                </chakra.button>
              )}
            </Box>
          ) : null}
        </PopoverContent>
      </PopoverRoot>
    </Stack>
  );
}

/** The end of a list with more: asks for the next page as it comes into view
 *  of the list (its scroll), with a button for the keyboard. */
function MoreSentinel({
  isLoading,
  onLoadMore,
}: {
  isLoading: boolean;
  onLoadMore: () => void;
}) {
  const { t } = useTranslation("common");
  const ref = useRef<HTMLDivElement>(null);
  const load = useRef(onLoadMore);
  useEffect(() => {
    load.current = onLoadMore;
  }, [onLoadMore]);
  useEffect(() => {
    const element = ref.current;
    if (isLoading || !element || typeof IntersectionObserver === "undefined")
      return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) load.current();
      },
      { root: element.parentElement, rootMargin: "120px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [isLoading]);
  return (
    <Flex ref={ref} justify="center" py="2">
      {isLoading ? (
        <Spinner
          size="sm"
          color="text.muted"
          aria-label={t("searchSelect.loading")}
        />
      ) : (
        <chakra.button
          type="button"
          fontSize="xs"
          color="text.muted"
          px="2"
          h="7"
          borderRadius="md"
          _hover={{ bg: "bg.muted" }}
          onClick={onLoadMore}
        >
          {t("searchSelect.loadMore")}
        </chakra.button>
      )}
    </Flex>
  );
}
