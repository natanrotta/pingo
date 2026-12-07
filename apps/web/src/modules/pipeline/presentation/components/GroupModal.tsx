import { useState, type FormEvent } from "react";
import { chakra, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  MAX_PIPELINE_NAME_LENGTH,
  type PipelineEmoji,
  type TagColor,
} from "@pingo/shared-types";
import { TagColorPicker, TagDot } from "@/modules/contacts";
import type { PipelineGroup } from "@/modules/pipeline/domain/entities/Pipeline";
import { EmojiGrid } from "@/modules/pipeline/presentation/components/EmojiGrid";
import {
  useCreatePipelineGroup,
  useUpdatePipelineGroup,
} from "@/modules/pipeline/presentation/hooks/usePipeline";
import { pipelineErrorKey } from "@/modules/pipeline/presentation/utils/pipelineErrors";
import { FormField } from "@/shared/components/forms/FormField";
import { FiCheck, FiPlus, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { useNotify } from "@/shared/hooks/useNotify";

const FORM_ID = "pipeline-group-form";

interface GroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The group to edit; none makes a new one. Mount one modal per opening
   *  (`key`): the form starts from it. */
  group?: PipelineGroup | null;
}

/** A group of origins: a name, one of the eight colors and an emoji, with a
 *  preview of how the selector shows it. A taken name is said beside the
 *  field. */
export function GroupModal({ isOpen, onClose, group = null }: GroupModalProps) {
  const { t } = useTranslation("pipeline");
  const { showError } = useNotify();
  const [name, setName] = useState(group?.name ?? "");
  const [color, setColor] = useState<TagColor>(group?.color ?? "blue");
  const [emoji, setEmoji] = useState<PipelineEmoji>(
    (group?.emoji as PipelineEmoji | undefined) ?? "🗂️",
  );
  const [error, setError] = useState<string | null>(null);
  const create = useCreatePipelineGroup();
  const update = useUpdatePipelineGroup();
  const trimmed = name.trim();

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return setError(t("errors.nameRequired"));
    const callbacks = {
      onSuccess: onClose,
      onError: (failure: unknown) => {
        const key = pipelineErrorKey(failure);
        if (key) setError(t(key));
        else showError(failure);
      },
    };
    const input = { name: trimmed, color, emoji };
    if (group) update.mutate({ id: group.id, input }, callbacks);
    else create.mutate(input, callbacks);
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t(group ? "groupModal.editTitle" : "groupModal.createTitle")}
      description={t("groupModal.description")}
      size="sm"
      primaryActionLabel={t(group ? "groupModal.save" : "groupModal.create")}
      primaryActionIcon={group ? <FiCheck aria-hidden /> : <FiPlus aria-hidden />}
      primaryActionFormId={FORM_ID}
      isPrimaryDisabled={!trimmed}
      isPrimaryLoading={create.isPending || update.isPending}
      cancelActionIcon={<FiX aria-hidden />}
      footerLeft={
        <Flex align="center" gap="2" minW={0} data-cy="pipeline-group-preview">
          <Text textStyle="overline" color="text.muted">
            {t("groupModal.preview")}
          </Text>
          <Text as="span" aria-hidden>
            {emoji}
          </Text>
          <TagDot color={color} />
          <Text as="span" fontSize="sm" fontWeight="medium" truncate>
            {trimmed || t("groupModal.previewEmpty")}
          </Text>
        </Flex>
      }
    >
      <chakra.form id={FORM_ID} onSubmit={handleSubmit} noValidate data-cy="pipeline-group-form">
        <Stack gap="4">
          <FormField
            label={t("groupModal.name")}
            placeholder={t("groupModal.namePlaceholder")}
            value={name}
            onChange={(value) => {
              setName(value);
              setError(null);
            }}
            error={error ?? undefined}
            maxLength={MAX_PIPELINE_NAME_LENGTH}
            autoComplete="off"
            autoFocus
          />
          <Stack gap="2">
            <Text textStyle="label" fontSize="sm">
              {t("groupModal.color")}
            </Text>
            <TagColorPicker value={color} onChange={setColor} />
          </Stack>
          <Stack gap="2">
            <Text textStyle="label" fontSize="sm">
              {t("groupModal.emoji")}
            </Text>
            <EmojiGrid value={emoji} onChange={setEmoji} />
          </Stack>
        </Stack>
      </chakra.form>
    </AppModal>
  );
}
