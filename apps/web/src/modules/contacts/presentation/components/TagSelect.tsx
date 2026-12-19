import { FIELD_HEIGHT } from "@pingo/theme";
import { memo, useId, useMemo, useRef, useState } from "react";
import { Box, chakra, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  PopoverAnchor,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/ui/popover";
import type {
  Tag,
  TagWithCount,
} from "@/modules/contacts/domain/entities/Contact";
import { TagChip } from "@/modules/contacts/presentation/components/TagChip";
import { TagCreateModal } from "@/modules/contacts/presentation/components/TagCreateModal";
import { TagDot } from "@/modules/contacts/presentation/components/TagDot";
import {
  filterTags,
  hasTagLabel,
} from "@/modules/contacts/presentation/utils/contactTags";
import { moveOptionFocus } from "@/modules/contacts/presentation/utils/optionFocus";
import {
  FiCheck,
  FiChevronDown,
  FiPlus,
  FiTag,
  FiX,
} from "@/shared/components/icons";
import { FilterBar } from "@/shared/components/ui/FilterBar";

interface TagSelectProps {
  tags: TagWithCount[];
  /** The ids of the tags chosen. */
  value: string[];
  onChange: (tagIds: string[]) => void;
  /** Whose tags these are, when not a contact's (a deal's). */
  label?: string;
  placeholder?: string;
}

/**
 * The tags of a contact: the chosen ones as chips in a field; the field opens
 * a list under it to find, check and uncheck any tag, and to make a new one
 * (which comes back checked). A search that names no tag offers to make it.
 */
export const TagSelect = memo(function TagSelect({
  tags,
  value,
  onChange,
  label,
  placeholder,
}: TagSelectProps) {
  const { t } = useTranslation("contacts");
  const labelId = useId();
  const [isOpen, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  // The list opens on its search.
  const searchRef = useRef<HTMLDivElement>(null);
  const searchOf = () => searchRef.current?.querySelector("input") ?? null;
  // One modal per opening, so its form starts from the search of that time.
  const [creating, setCreating] = useState<{ key: number; label: string }>();

  const chosen = useMemo(
    () =>
      value.flatMap((id) => {
        const tag = tags.find((item) => item.id === id);
        return tag ? [tag] : [];
      }),
    [tags, value],
  );
  const shown = useMemo(() => filterTags(tags, search), [tags, search]);
  const typed = search.trim();
  const offersTyped = typed !== "" && !hasTagLabel(tags, typed);

  const toggle = (id: string) =>
    onChange(
      value.includes(id) ? value.filter((item) => item !== id) : [...value, id],
    );
  const changeOpen = (open: boolean) => {
    setOpen(open);
    if (!open) setSearch("");
  };
  // The modal opens once the list is gone: the list gives the focus back to
  // the field as it closes, which would close a modal already open.
  const pendingLabel = useRef<string | null>(null);
  const startCreate = () => {
    pendingLabel.current = offersTyped ? typed : "";
    changeOpen(false);
  };
  const openPending = () => {
    const label = pendingLabel.current;
    if (label === null) return;
    pendingLabel.current = null;
    setCreating((current) => ({ key: (current?.key ?? 0) + 1, label }));
  };
  const created = (tag: Tag) =>
    onChange(value.includes(tag.id) ? value : [...value, tag.id]);

  return (
    <Stack gap="1.5">
      <Text id={labelId} textStyle="label" fontSize="sm">
        {label ?? t("form.tags")}
      </Text>
      <PopoverRoot
        open={isOpen}
        onOpenChange={({ open }) => changeOpen(open)}
        onExitComplete={openPending}
        positioning={{ placement: "bottom-start", sameWidth: true }}
        initialFocusEl={searchOf}
        lazyMount
        unmountOnExit
      >
        <PopoverAnchor asChild>
          <Flex
            data-cy="contact-tag-select"
            align="center"
            gap="2"
            minH={FIELD_HEIGHT}
            py="1"
            ps="2.5"
            pe="1.5"
            bg="bg.surface"
            borderWidth="1px"
            borderColor={isOpen ? "border.focus" : "border.default"}
            borderRadius="md"
            boxShadow={isOpen ? "input-focus" : undefined}
            transition="border-color 150ms ease, box-shadow 150ms ease"
            _hover={{ borderColor: isOpen ? "border.focus" : "border.strong" }}
            _focusWithin={{ borderColor: "border.focus" }}
          >
            <Icon boxSize={3.5} color="text.muted" flexShrink={0} aria-hidden>
              <FiTag />
            </Icon>
            {chosen.length > 0 ? (
              <Flex gap="1" wrap="wrap" minW={0}>
                {chosen.map((tag) => (
                  <TagChip key={tag.id} color={tag.color} label={tag.label}>
                    <chakra.button
                      type="button"
                      onClick={() => toggle(tag.id)}
                      aria-label={t("form.removeTag", { label: tag.label })}
                      display="grid"
                      placeItems="center"
                      boxSize="4"
                      borderRadius="full"
                      color="inherit"
                      opacity={0.7}
                      _hover={{ bg: "bg.active", opacity: 1 }}
                      _focusVisible={{
                        outline: "2px solid",
                        outlineColor: "border.brand",
                      }}
                    >
                      <FiX width={10} height={10} aria-hidden />
                    </chakra.button>
                  </TagChip>
                ))}
              </Flex>
            ) : null}
            <PopoverTrigger asChild>
              <chakra.button
                type="button"
                aria-labelledby={labelId}
                data-cy="contact-tag-select-trigger"
                flex="1"
                minW="6"
                alignSelf="stretch"
                display="flex"
                alignItems="center"
                justifyContent="space-between"
                gap="2"
                textAlign="start"
                color="text.placeholder"
                fontSize={{ base: "16px", md: "sm" }}
                outline="none"
              >
                <chakra.span truncate>
                  {chosen.length === 0 ? (placeholder ?? t("tagSelect.placeholder")) : null}
                </chakra.span>
                <Icon boxSize={3.5} color="text.muted" aria-hidden>
                  <FiChevronDown />
                </Icon>
              </chakra.button>
            </PopoverTrigger>
          </Flex>
        </PopoverAnchor>
        {/* Inside the modal, which hides what is outside it. */}
        <PopoverContent
          portalled={false}
          w="var(--reference-width)"
          minW="260px"
          p="0"
          overflow="hidden"
        >
          <Box onKeyDown={moveOptionFocus}>
            <Box p="2" borderBottomWidth="1px" borderColor="border.subtle" ref={searchRef}>
              <FilterBar
                size="sm"
                searchValue={search}
                onSearchChange={setSearch}
                searchPlaceholder={t("tagSelect.search")}
                searchLabel={t("tagSelect.searchLabel")}
              />
            </Box>
            <Box
              role="listbox"
              aria-multiselectable
              aria-labelledby={labelId}
              maxH="240px"
              overflowY="auto"
              p="1"
            >
              {shown.length === 0 ? (
                <Text px="2.5" py="2" fontSize="sm" color="text.muted">
                  {tags.length === 0
                    ? t("tagSelect.empty")
                    : t("tagSelect.noResults")}
                </Text>
              ) : (
                shown.map((tag) => {
                  const isChosen = value.includes(tag.id);
                  return (
                    <chakra.button
                      key={tag.id}
                      type="button"
                      role="option"
                      aria-selected={isChosen}
                      onClick={() => toggle(tag.id)}
                      display="flex"
                      alignItems="center"
                      gap="2.5"
                      w="full"
                      minH="8"
                      px="2.5"
                      borderRadius="7px"
                      fontSize="sm"
                      textAlign="start"
                      color="text.primary"
                      bg={isChosen ? "bg.muted" : undefined}
                      transition="background-color 100ms ease"
                      _hover={{ bg: "bg.hover" }}
                      _focusVisible={{ bg: "bg.hover", outline: "none" }}
                    >
                      <TagDot color={tag.color} />
                      <chakra.span flex="1" truncate>
                        {tag.label}
                      </chakra.span>
                      {isChosen ? (
                        <Icon boxSize={3.5} color="text.primary" aria-hidden>
                          <FiCheck />
                        </Icon>
                      ) : null}
                    </chakra.button>
                  );
                })
              )}
            </Box>
          </Box>
          <Box p="1" borderTopWidth="1px" borderColor="border.subtle">
            <chakra.button
              type="button"
              onClick={startCreate}
              data-cy="contact-tag-create"
              display="flex"
              alignItems="center"
              gap="2"
              w="full"
              minH="8"
              px="2.5"
              borderRadius="7px"
              fontSize="sm"
              fontWeight="500"
              color="text.primary"
              _hover={{ bg: "bg.hover" }}
              _focusVisible={{ bg: "bg.hover", outline: "none" }}
            >
              <Icon boxSize={3.5} color="text.muted" aria-hidden>
                <FiPlus />
              </Icon>
              <chakra.span truncate>
                {offersTyped
                  ? t("tagSelect.createNamed", { label: typed })
                  : t("tagSelect.create")}
              </chakra.span>
            </chakra.button>
          </Box>
        </PopoverContent>
      </PopoverRoot>
      {creating ? (
        <TagCreateModal
          key={creating.key}
          isOpen
          onClose={() => setCreating(undefined)}
          initialLabel={creating.label}
          onCreated={created}
        />
      ) : null}
    </Stack>
  );
});
