import { memo, useMemo, useRef, useState } from "react";
import { Box, Button, chakra, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { TAG_MATCHES } from "@pingo/shared-types";
import { Checkbox } from "@/components/ui/checkbox";
import {
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/ui/popover";
import type {
  TagMatch,
  TagWithCount,
} from "@/modules/contacts/domain/entities/Contact";
import { TagDot } from "@/modules/contacts/presentation/components/TagDot";
import { filterTags } from "@/modules/contacts/presentation/utils/contactTags";
import { moveOptionFocus } from "@/modules/contacts/presentation/utils/optionFocus";
import { FiChevronDown, FiTag } from "@/shared/components/icons";
import { CountBadge } from "@/shared/components/ui/CountBadge";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";

interface TagsFilterMenuProps {
  tags: TagWithCount[];
  tagIds: readonly string[];
  /** Without `onMatchChange`, "any" only: no choice is shown. */
  tagMatch?: TagMatch;
  onToggle: (tagId: string) => void;
  onMatchChange?: (value: TagMatch) => void;
  onClear: () => void;
  /** `false` inside a modal: the list renders in the dialog, not over it. */
  portalled?: boolean;
}

/** The filter by tags: found by name, any number of them checked (each as its
 *  chip, with its count), and whether a contact needs any of them or all. */
export const TagsFilterMenu = memo(function TagsFilterMenu({
  tags,
  tagIds,
  tagMatch = "any",
  onToggle,
  onMatchChange,
  onClear,
  portalled = true,
}: TagsFilterMenuProps) {
  const { t } = useTranslation("contacts");
  const [search, setSearch] = useState("");
  // The list opens on its search.
  const searchRef = useRef<HTMLDivElement>(null);
  const searchOf = () => searchRef.current?.querySelector("input") ?? null;
  const shown = useMemo(() => filterTags(tags, search), [tags, search]);
  const isActive = tagIds.length > 0;
  const matchOptions = useMemo(
    () =>
      TAG_MATCHES.map((value) => ({
        value,
        label: t(`filter.matchOption.${value}`),
      })),
    [t],
  );

  return (
    <PopoverRoot
      positioning={{ placement: "bottom-end" }}
      onOpenChange={({ open }) => {
        if (!open) setSearch("");
      }}
      initialFocusEl={searchOf}
      lazyMount
      unmountOnExit
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          data-cy="contacts-tags-filter"
          data-active={isActive || undefined}
          aria-label={
            isActive
              ? t("filter.tagsActive", { count: tagIds.length })
              : undefined
          }
          borderColor={isActive ? "border.brand" : undefined}
          bg={isActive ? "bg.brand.subtle" : undefined}
          color={isActive ? "text.brand" : undefined}
        >
          <Icon boxSize={3.5} aria-hidden>
            <FiTag />
          </Icon>
          {t("filter.tags")}
          {isActive ? (
            <CountBadge count={tagIds.length} variant="solid" />
          ) : null}
          <Icon boxSize={3.5} color="text.muted" aria-hidden>
            <FiChevronDown />
          </Icon>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        w="296px"
        p="0"
        overflow="hidden"
        borderRadius="xl"
        portalled={portalled}
      >
        <Box onKeyDown={moveOptionFocus}>
          <Stack
            gap="2"
            p="2"
            borderBottomWidth="1px"
            borderColor="border.subtle"
            ref={searchRef}
          >
            <FilterBar
              size="sm"
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder={t("tagSelect.search")}
              searchLabel={t("tagSelect.searchLabel")}
            />
          </Stack>
          <Stack
            gap="0"
            maxH="min(280px, var(--available-height))"
            overflowY="auto"
            p="1.5"
            role="group"
            aria-label={t("filter.tags")}
          >
            {shown.length === 0 ? (
              <Text px="2" py="1.5" fontSize="sm" color="text.muted">
                {tags.length === 0
                  ? t("filter.noTags")
                  : t("tagSelect.noResults")}
              </Text>
            ) : (
              shown.map((tag) => (
                <Checkbox
                  key={tag.id}
                  size="sm"
                  checked={tagIds.includes(tag.id)}
                  onCheckedChange={() => onToggle(tag.id)}
                  px="2.5"
                  minH="9"
                  borderRadius="lg"
                  cursor="pointer"
                  _hover={{ bg: "bg.hover" }}
                  // The label takes the row, so the count sits at its end.
                  css={{
                    "& .chakra-checkbox__label": { flex: 1, minWidth: 0 },
                  }}
                >
                  <Flex align="center" gap="2" minW={0} flex="1">
                    <TagDot color={tag.color} />
                    <chakra.span fontSize="sm" color="text.primary" truncate>
                      {tag.label}
                    </chakra.span>
                    {/* The count is what the menu of bulk actions says too;
                        the name of the box is the tag alone. */}
                    <chakra.span
                      aria-hidden
                      ms="auto"
                      textStyle="numeric"
                      fontSize="xs"
                      color="text.muted"
                    >
                      {tag.contactCount}
                    </chakra.span>
                  </Flex>
                </Checkbox>
              ))
            )}
          </Stack>
        </Box>
        {onMatchChange || isActive ? (
          <Stack gap="2" p="2" borderTopWidth="1px" borderColor="border.subtle">
            {onMatchChange ? (
              <>
                <Text fontSize="xs" color="text.muted" px="1">
                  {t("filter.match")}
                </Text>
                <SegmentedControl<TagMatch>
                  value={tagMatch}
                  onChange={onMatchChange}
                  options={matchOptions}
                  ariaLabel={t("filter.match")}
                  isFitted
                />
              </>
            ) : null}
            <Button
              size="xs"
              variant="ghost"
              onClick={onClear}
              disabled={!isActive}
              color="text.secondary"
            >
              {t("filter.clear")}
            </Button>
          </Stack>
        ) : null}
      </PopoverContent>
    </PopoverRoot>
  );
});
