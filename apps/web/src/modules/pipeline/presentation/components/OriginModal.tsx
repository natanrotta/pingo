import { useState, type FormEvent } from "react";
import { chakra, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MAX_PIPELINE_NAME_LENGTH } from "@pingo/shared-types";
import type {
  Pipeline,
  PipelineGroup,
} from "@/modules/pipeline/domain/entities/Pipeline";
import {
  useCreatePipeline,
  useUpdatePipeline,
} from "@/modules/pipeline/presentation/hooks/usePipeline";
import { pipelineErrorKey } from "@/modules/pipeline/presentation/utils/pipelineErrors";
import { FormField } from "@/shared/components/forms/FormField";
import { SelectField } from "@/shared/components/forms/SelectField";
import { FiCheck, FiPlus, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { useNotify } from "@/shared/hooks/useNotify";

const FORM_ID = "pipeline-origin-form";

interface OriginModalProps {
  isOpen: boolean;
  onClose: () => void;
  groups: PipelineGroup[];
  /** The origin to edit; none makes a new one. Mount one modal per opening
   *  (`key`): the form starts from it. */
  origin?: Pipeline | null;
  /** The group a new origin starts in (the "+" of a group). */
  initialGroupId?: string;
  /** The origin made, after the modal closes. */
  onCreated?: (id: string) => void;
}

/** An origin: a name and the group it is in. A new one starts with Base and
 *  Concluído. */
export function OriginModal({
  isOpen,
  onClose,
  groups,
  origin = null,
  initialGroupId,
  onCreated,
}: OriginModalProps) {
  const { t } = useTranslation("pipeline");
  const { showError } = useNotify();
  const [name, setName] = useState(origin?.name ?? "");
  const [groupId, setGroupId] = useState(
    origin?.groupId ?? initialGroupId ?? groups[0]?.id ?? "",
  );
  const [error, setError] = useState<string | null>(null);
  const create = useCreatePipeline();
  const update = useUpdatePipeline();
  const trimmed = name.trim();
  const groupName = groups.find((group) => group.id === groupId)?.name ?? "";

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!trimmed) return setError(t("errors.nameRequired"));
    const onError = (failure: unknown) => {
      const key = pipelineErrorKey(failure);
      if (key) setError(t(key));
      else showError(failure);
    };
    const input = { name: trimmed, ...(groupId ? { groupId } : {}) };
    if (origin) {
      update.mutate({ id: origin.id, input }, { onSuccess: onClose, onError });
    } else {
      create.mutate(input, {
        onSuccess: (detail) => {
          onClose();
          onCreated?.(detail.pipeline.id);
        },
        onError,
      });
    }
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t(origin ? "originModal.editTitle" : "originModal.createTitle")}
      description={t(origin ? "originModal.editDescription" : "originModal.description")}
      size="sm"
      primaryActionLabel={
        origin
          ? t("originModal.save")
          : groupName
            ? t("originModal.createIn", { group: groupName })
            : t("originModal.create")
      }
      primaryActionIcon={origin ? <FiCheck aria-hidden /> : <FiPlus aria-hidden />}
      primaryActionFormId={FORM_ID}
      isPrimaryDisabled={!trimmed}
      isPrimaryLoading={create.isPending || update.isPending}
      cancelActionIcon={<FiX aria-hidden />}
    >
      <chakra.form id={FORM_ID} onSubmit={handleSubmit} noValidate data-cy="pipeline-origin-form">
        <Stack gap="4">
          <FormField
            label={t("originModal.name")}
            placeholder={t("originModal.namePlaceholder")}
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
          {groups.length > 0 ? (
            <SelectField
              label={t("originModal.group")}
              value={groupId}
              onChange={setGroupId}
              options={groups.map((group) => ({
                value: group.id,
                label: `${group.emoji} ${group.name}`,
              }))}
              data-cy="pipeline-origin-group"
            />
          ) : null}
        </Stack>
      </chakra.form>
    </AppModal>
  );
}
