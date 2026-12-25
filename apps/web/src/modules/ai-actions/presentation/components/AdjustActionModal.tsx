import { useState } from "react";
import { MAX_AI_ACTION_DECISION_REASON } from "@pingo/shared-types";
import { useTranslation } from "react-i18next";
import { TextAreaField } from "@/shared/components/forms/TextAreaField";
import { AppModal } from "@/shared/components/ui/AppModal";
import type { AiAction } from "@/modules/ai-actions/domain/entities/AiAction";

interface AdjustActionModalProps {
  action: AiAction;
  isSending: boolean;
  onClose: () => void;
  onSubmit: (reason: string) => void;
}

/**
 * "Pedir ajuste": the no that leaves the work with the agent. What the person
 * writes is what the agent reads to change the request and ask again.
 */
export function AdjustActionModal({
  action,
  isSending,
  onClose,
  onSubmit,
}: AdjustActionModalProps) {
  const { t } = useTranslation("aiActions");
  const [reason, setReason] = useState("");
  const written = reason.trim();

  return (
    <AppModal
      isOpen
      onClose={onClose}
      size="sm"
      title={t("adjust.title")}
      description={action.title}
      isLocked={isSending}
      primaryActionLabel={t("adjust.send")}
      onPrimaryAction={() => onSubmit(written)}
      isPrimaryLoading={isSending}
      isPrimaryDisabled={written === ""}
    >
      <TextAreaField
        label={t("adjust.reason")}
        placeholder={t("adjust.placeholder")}
        helperText={t("adjust.hint", { agent: action.agent.name })}
        value={reason}
        onChange={setReason}
        maxLength={MAX_AI_ACTION_DECISION_REASON}
        rows={4}
        autoFocus
      />
    </AppModal>
  );
}
