import { retryDeadline } from "@/core/errors/AppError";
import { useMemo, useState } from "react";
import { Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { TAG_COLORS } from "@pingo/shared-types";
import type { Tag } from "@/modules/contacts/domain/entities/Contact";
import { TagChip } from "@/modules/contacts/presentation/components/TagChip";
import { TagDot } from "@/modules/contacts/presentation/components/TagDot";
import {
  useCreateTag,
  useTagPage,
} from "@/modules/contacts/application/query/useTags";
import { SearchSelect } from "@/shared/components/ui/SearchSelect";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { useNotify } from "@/shared/hooks/useNotify";

interface TagPickerProps {
  label: string;
  placeholder: string;
  /** The ids of the tags chosen. */
  value: string[];
  onChange: (tagIds: string[]) => void;
  /** Tags already known (the account's), so a chosen one shows its chip
   *  before its page is read. */
  known?: Tag[];
  /** Tags not offered (the contact's own, on a deal). */
  exclude?: ReadonlySet<string>;
  "data-cy"?: string;
}

/** Tags to check and uncheck: the chosen ones as chips in the field, the list
 *  searched on the server 20 at a time, and a new tag made on the spot (in the
 *  next color of the palette), checked at once. */
export function TagPicker({
  label,
  placeholder,
  value,
  onChange,
  known = [],
  exclude,
  "data-cy": dataCy,
}: TagPickerProps) {
  const { t } = useTranslation("contacts");
  const { showError } = useNotify();
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 250).trim();
  const [isOpen, setOpen] = useState(false);
  const page = useTagPage(debounced, isOpen);
  const create = useCreateTag();
  // Tags met while picking: a chip keeps its label after its page is gone.
  const [met, setMet] = useState<Record<string, Tag>>({});
  const items = useMemo(
    () =>
      (page.data?.pages.flatMap((item) => item.tags) ?? []).filter(
        (tag) => !exclude?.has(tag.id),
      ),
    [page.data, exclude],
  );
  const byId = useMemo(() => {
    const map = new Map<string, Tag>(Object.entries(met));
    for (const tag of known) map.set(tag.id, tag);
    for (const tag of items) map.set(tag.id, tag);
    return map;
  }, [known, items, met]);
  const chosen = value.flatMap((id) => {
    const tag = byId.get(id);
    return tag ? [tag] : [];
  });

  const toggle = (tag: Tag) => {
    setMet((current) => ({ ...current, [tag.id]: tag }));
    onChange(
      value.includes(tag.id)
        ? value.filter((id) => id !== tag.id)
        : [...value, tag.id],
    );
  };

  return (
    <SearchSelect<Tag>
      label={label}
      placeholder={placeholder}
      searchPlaceholder={t("tags.searchPlaceholder")}
      value={
        chosen.length > 0
          ? chosen.map((tag) => (
              <TagChip key={tag.id} label={tag.label} color={tag.color} />
            ))
          : null
      }
      search={search}
      onSearchChange={setSearch}
      onOpenChange={setOpen}
      items={items}
      getKey={(tag) => tag.id}
      renderItem={(tag) => (
        <>
          <TagDot color={tag.color} />
          <Text fontSize="sm" color="text.primary" truncate>
            {tag.label}
          </Text>
        </>
      )}
      isSelected={(tag) => value.includes(tag.id)}
      onSelect={toggle}
      isMultiple
      isLoading={page.isPending}
      hasMore={page.hasNextPage}
      loadFailed={page.isFetchNextPageError}
      retryAt={retryDeadline(page)}
      isLoadingMore={page.isFetching || page.isPlaceholderData}
      onLoadMore={() => void page.fetchNextPage()}
      createLabel={t("tags.new")}
      onCreate={async (name) => {
        try {
          const color =
            TAG_COLORS[
              (known.length + Object.keys(met).length) % TAG_COLORS.length
            ]!;
          toggle(await create.mutateAsync({ label: name, color }));
        } catch (error) {
          showError(error);
        }
      }}
      isCreating={create.isPending}
      hasLabel={(name) =>
        items.some((tag) => tag.label.toLowerCase() === name.toLowerCase())
      }
      emptyText={t("tags.noResults")}
      data-cy={dataCy}
    />
  );
}
