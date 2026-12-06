import { useState } from "react";
import { Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { LostReason } from "@/modules/pipeline/domain/entities/Pipeline";
import { FiCheck, FiX } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import { LostReasonSelect } from "./LostReasonSelect";

type ClosedStatus = "WON" | "LOST";
const CLOSED_STATUSES: ClosedStatus[] = ["WON", "LOST"];

interface CloseDealModalProps {
  isOpen: boolean;
  onClose: () => void;
  status: ClosedStatus;
  name: string;
  isSaving: boolean;
  /** Lost: the id of the account's reason picked, if any. */
  onConfirm: (lostReasonId: string | undefined) => void;
  /** Given, won or lost is chosen here (a card dropped on Concluído). */
  onStatusChange?: (status: ClosedStatus) => void;
}

/** Won or lost, confirmed; a lost one may say why: one of the account's
 *  reasons, or a new one made on the spot. */
export function CloseDealModal({
  isOpen,
  onClose,
  status,
  name,
  isSaving,
  onConfirm,
  onStatusChange,
}: CloseDealModalProps) {
  const { t } = useTranslation("pipeline");
  const isLost = status === "LOST";
  const [reason, setReason] = useState<LostReason | null>(null);

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={
        onStatusChange
          ? t("deals.drag.closeTitle")
          : t(isLost ? "deals.close.lostTitle" : "deals.close.wonTitle")
      }
      description={
        onStatusChange
          ? t("deals.drag.closeDescription", { name })
          : t(isLost ? "deals.close.lostDescription" : "deals.close.wonDescription", { name })
      }
      size="sm"
      primaryActionLabel={t(isLost ? "deals.close.lostTitle" : "deals.close.wonTitle")}
      primaryActionIcon={isLost ? <FiX aria-hidden /> : <FiCheck aria-hidden />}
      onPrimaryAction={() => onConfirm(isLost ? reason?.id : undefined)}
      isPrimaryLoading={isSaving}
    >
      <Stack gap="3">
        {onStatusChange ? (
          <SegmentedControl<ClosedStatus>
            value={status}
            onChange={onStatusChange}
            options={CLOSED_STATUSES.map((value) => ({ value, label: t(`deals.status.${value}`) }))}
            ariaLabel={t("deals.drawer.status")}
            isFitted
          />
        ) : null}
        {isLost ? <LostReasonSelect value={reason} onChange={setReason} /> : null}
      </Stack>
    </AppModal>
  );
}
