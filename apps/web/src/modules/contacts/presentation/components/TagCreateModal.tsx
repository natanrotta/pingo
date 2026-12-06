import { useState, type FormEvent } from "react";
import { chakra, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { TagColor } from "@pingo/shared-types";
import type { Tag } from "@/modules/contacts/domain/entities/Contact";
import { TagChip } from "@/modules/contacts/presentation/components/TagChip";
import { TagColorPicker } from "@/modules/contacts/presentation/components/TagColorPicker";
import { useCreateTag } from "@/modules/contacts/presentation/hooks/useTags";
import { MAX_TAG_LABEL } from "@/modules/contacts/presentation/utils/contactTags";
import { DEFAULT_TAG_COLOR } from "@/modules/contacts/presentation/utils/tagColors";
import { tagErrorKey } from "@/modules/contacts/presentation/utils/tagErrors";
import { FormField } from "@/shared/components/forms/FormField";
import { FiPlus, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { useNotify } from "@/shared/hooks/useNotify";

const FORM_ID = "tag-create-form";

interface TagCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** What the name starts with (the search that found no tag). Mount one
   *  modal per opening (`key`): the form starts from it. */
  initialLabel?: string;
  /** The tag made, after the modal closes. */
  onCreated?: (tag: Tag) => void;
}

/** A new tag: a short name and one of the eight colors, with a preview of
 *  the chip it makes. A taken name is said beside the field. */
export function TagCreateModal({
  isOpen,
  onClose,
  initialLabel = "",
  onCreated,
}: TagCreateModalProps) {
  const { t } = useTranslation("contacts");
  const { showError } = useNotify();
  const [label, setLabel] = useState(initialLabel.slice(0, MAX_TAG_LABEL));
  const [color, setColor] = useState<TagColor>(DEFAULT_TAG_COLOR);
  const [error, setError] = useState<string | null>(null);
  const createTag = useCreateTag();
  const name = label.trim();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    // React carries a submit up through portals: opened from the contact
    // form, this one would otherwise submit that form too.
    event.stopPropagation();
    if (!name) return setError(t("tags.errors.labelRequired"));
    createTag.mutate(
      { label: name, color },
      {
        onSuccess: (tag) => {
          onClose();
          onCreated?.(tag);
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
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("tagCreate.title")}
      description={t("tagCreate.description")}
      size="sm"
      primaryActionLabel={t("tagCreate.create")}
      primaryActionIcon={<FiPlus aria-hidden />}
      primaryActionFormId={FORM_ID}
      isPrimaryDisabled={!name}
      isPrimaryLoading={createTag.isPending}
      cancelActionIcon={<FiX aria-hidden />}
      footerLeft={
        <Flex align="center" gap="2" minW={0} data-cy="tag-create-preview">
          <Text textStyle="overline" color="text.muted">
            {t("tagCreate.preview")}
          </Text>
          <TagChip
            color={color}
            label={name || t("tagCreate.previewEmpty")}
          />
        </Flex>
      }
    >
      <chakra.form
        id={FORM_ID}
        onSubmit={handleSubmit}
        noValidate
        data-cy="tag-create-form"
      >
        <Stack gap="4">
          <FormField
            label={t("tagCreate.name")}
            placeholder={t("tagCreate.namePlaceholder")}
            value={label}
            onChange={(value) => {
              setLabel(value);
              setError(null);
            }}
            error={error ?? undefined}
            maxLength={MAX_TAG_LABEL}
            autoComplete="off"
            autoFocus
            endElement={
              <span aria-hidden>{`${label.length}/${MAX_TAG_LABEL}`}</span>
            }
            aria-describedby="tag-create-count"
          />
          <chakra.span id="tag-create-count" srOnly>
            {t("tagCreate.count", { count: label.length, max: MAX_TAG_LABEL })}
          </chakra.span>
          <Stack gap="2">
            <Text textStyle="label" fontSize="sm">
              {t("tagCreate.color")}
            </Text>
            <TagColorPicker value={color} onChange={setColor} />
          </Stack>
        </Stack>
      </chakra.form>
    </AppModal>
  );
}
