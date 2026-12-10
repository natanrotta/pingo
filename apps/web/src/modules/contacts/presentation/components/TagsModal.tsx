import { useMemo, useState, type FormEvent } from "react";
import { Box, Button, chakra, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { TagColor } from "@pingo/shared-types";
import type { TagWithCount } from "@/modules/contacts/domain/entities/Contact";
import { TagColorPicker } from "@/modules/contacts/presentation/components/TagColorPicker";
import { TagRow } from "@/modules/contacts/presentation/components/TagRow";
import { useCreateTag } from "@/modules/contacts/presentation/hooks/useTags";
import {
  filterTags,
  MAX_TAG_LABEL,
} from "@/modules/contacts/presentation/utils/contactTags";
import { DEFAULT_TAG_COLOR } from "@/modules/contacts/presentation/utils/tagColors";
import { tagErrorKey } from "@/modules/contacts/presentation/utils/tagErrors";
import { FormField } from "@/shared/components/forms/FormField";
import { FiTag } from "@/shared/components/icons";
import { SectionCardSkeleton } from "@/shared/components/skeletons/SectionCardSkeleton";
import { AppModal } from "@/shared/components/ui/AppModal";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { PageIconTile } from "@/shared/components/ui/PageIconTile";
import { useNotify } from "@/shared/hooks/useNotify";

interface TagsModalProps {
  isOpen: boolean;
  onClose: () => void;
  tags: TagWithCount[];
  isLoading: boolean;
}

/**
 * The tags of the account: found by name, renamed, recolored and deleted in
 * place, and made in the band at the bottom (a color and a name).
 */
export function TagsModal({
  isOpen,
  onClose,
  tags,
  isLoading,
}: TagsModalProps) {
  const { t } = useTranslation("contacts");
  const [search, setSearch] = useState("");
  const shown = useMemo(() => filterTags(tags, search), [tags, search]);

  const renderList = () => {
    if (isLoading) {
      return (
        <Box px="6" py="3">
          <SectionCardSkeleton lines={4} />
        </Box>
      );
    }
    if (tags.length === 0) {
      return (
        <EmptyState
          icon={FiTag}
          title={t("tags.empty.title")}
          description={t("tags.empty.description")}
          size="sm"
        />
      );
    }
    if (shown.length === 0) {
      return (
        <EmptyState
          icon={FiTag}
          title={t("tags.noResults")}
          description={t("tags.noResultsDescription")}
          size="sm"
        />
      );
    }
    return (
      <Stack gap="0" role="list" aria-label={t("tags.title")}>
        {shown.map((tag) => (
          <Box
            key={tag.id}
            role="listitem"
            px="6"
            borderBottomWidth="1px"
            borderColor="border.subtle"
          >
            <TagRow tag={tag} />
          </Box>
        ))}
      </Stack>
    );
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("tags.title")}
      description={t("tags.description")}
      titleIcon={<PageIconTile icon={FiTag} />}
      size="md"
      isBodyFlush
      hideFooter
    >
      <Stack gap="0" data-cy="tags-modal">
        <Box px="6" pb="3" borderBottomWidth="1px" borderColor="border.subtle">
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("tags.searchPlaceholder")}
            searchLabel={t("tags.searchLabel")}
          />
        </Box>
        <Box maxH="min(420px, 50dvh)" overflowY="auto">
          {renderList()}
        </Box>
        <TagCreateBand />
      </Stack>
    </AppModal>
  );
}

/** A new tag at the foot of the modal: a color, a name, Criar. A taken name
 *  is said under the field. */
function TagCreateBand() {
  const { t } = useTranslation("contacts");
  const { showError } = useNotify();
  const [label, setLabel] = useState("");
  const [color, setColor] = useState<TagColor>(DEFAULT_TAG_COLOR);
  const [error, setError] = useState<string | null>(null);
  const createTag = useCreateTag();
  const name = label.trim();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!name) return setError(t("tags.errors.labelRequired"));
    createTag.mutate(
      { label: name, color },
      {
        onSuccess: () => {
          setLabel("");
          setError(null);
        },
        onError: (failure) => {
          const key = tagErrorKey(failure);
          if (key) setError(t(key));
          else showError(failure);
        },
      },
    );
  };

  return (
    <chakra.form
      onSubmit={handleSubmit}
      noValidate
      px="6"
      pt="4"
      pb="5"
      bg="bg.subtle"
      data-cy="tag-create-form"
      aria-label={t("tags.new")}
    >
      <Stack gap="3">
        <Text textStyle="label" color="text.secondary">
          {t("tags.new")}
        </Text>
        <TagColorPicker value={color} onChange={setColor} />
        <Flex gap="2" align="flex-start">
          <Box flex="1" minW={0}>
            <FormField
              aria-label={t("tagCreate.name")}
              placeholder={t("tags.newPlaceholder")}
              value={label}
              onChange={(value) => {
                setLabel(value);
                setError(null);
              }}
              error={error ?? undefined}
              maxLength={MAX_TAG_LABEL}
              autoComplete="off"
            />
          </Box>
          <Button type="submit" disabled={!name} loading={createTag.isPending}>
            {t("tagCreate.create")}
          </Button>
        </Flex>
      </Stack>
    </chakra.form>
  );
}
