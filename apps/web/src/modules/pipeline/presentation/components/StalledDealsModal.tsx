import { type FormEvent, useState } from "react";
import { chakra } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MAX_STALLED_DAYS } from "@pingo/shared-types";
import { useSetStalledDays } from "@/modules/pipeline/application/query/usePipeline";
import type { Pipeline } from "@/modules/pipeline/domain/entities/Pipeline";
import { FormField } from "@/shared/components/forms/FormField";
import { FiCheck, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { useNotify } from "@/shared/hooks/useNotify";

const FORM_ID = "pipeline-stalled-form";

interface StalledDealsModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Mount one modal per opening (`key`): the field starts from it. */
  pipeline: Pipeline;
}

/** After how many days in the same stage a deal is told as stalled; empty
 *  tells nothing. */
export function StalledDealsModal({
  isOpen,
  onClose,
  pipeline,
}: StalledDealsModalProps) {
  const { t } = useTranslation("pipeline");
  const { showSuccess } = useNotify();
  const [text, setText] = useState(String(pipeline.stalledDays ?? ""));
  const save = useSetStalledDays();
  const days = text === "" ? null : Number(text);
  const isValid = days === null || (days >= 1 && days <= MAX_STALLED_DAYS);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isValid) return;
    save.mutate(
      { id: pipeline.id, days },
      {
        onSuccess: () => {
          showSuccess(t(days === null ? "stalled.off" : "stalled.saved"));
          onClose();
        },
      },
    );
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("stalled.title")}
      description={t("stalled.description")}
      size="sm"
      primaryActionLabel={t("stalled.save")}
      primaryActionIcon={<FiCheck aria-hidden />}
      primaryActionFormId={FORM_ID}
      isPrimaryDisabled={!isValid}
      isPrimaryLoading={save.isPending}
      cancelActionIcon={<FiX aria-hidden />}
    >
      <chakra.form
        id={FORM_ID}
        onSubmit={submit}
        noValidate
        data-cy="pipeline-stalled-form"
      >
        <FormField
          label={t("stalled.days")}
          placeholder={t("stalled.placeholder")}
          helperText={t("stalled.hint")}
          error={
            isValid ? undefined : t("stalled.range", { max: MAX_STALLED_DAYS })
          }
          value={text}
          onChange={(value) => setText(value.replace(/\D/g, ""))}
          inputMode="numeric"
          maxLength={3}
          autoComplete="off"
          autoFocus
        />
      </chakra.form>
    </AppModal>
  );
}
