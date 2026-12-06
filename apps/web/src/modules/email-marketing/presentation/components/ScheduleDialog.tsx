import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ScheduleFields } from "@/modules/email-marketing/presentation/components/ScheduleFields";
import {
  defaultSchedule,
  fromScheduledAt,
  scheduleProblem,
  toScheduledAt,
} from "@/modules/email-marketing/presentation/utils/scheduleInput";

interface ScheduleDialogProps {
  isOpen: boolean;
  onClose: () => void;
  /** The current schedule, when moving one. */
  current: string | null;
  isSaving: boolean;
  onSchedule: (scheduledAt: string) => void;
}

/** "Agendar" / "Mudar data": a time 5 minutes to 90 days ahead. */
export function ScheduleDialog({
  isOpen,
  onClose,
  current,
  isSaving,
  onSchedule,
}: ScheduleDialogProps) {
  const { t } = useTranslation("emailMarketing");
  const [value, setValue] = useState(() =>
    current ? fromScheduledAt(current) : defaultSchedule(),
  );
  const [touched, setTouched] = useState(false);
  const problem = scheduleProblem(value);

  const submit = () => {
    setTouched(true);
    const at = toScheduledAt(value);
    if (problem || !at) return;
    onSchedule(at);
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={current ? t("detail.reschedule") : t("detail.schedule")}
      primaryActionLabel={t("detail.scheduleConfirm")}
      onPrimaryAction={submit}
      isPrimaryLoading={isSaving}
      size="sm"
    >
      <ScheduleFields
        value={value}
        onChange={setValue}
        error={touched && problem ? t(`errors.schedule_${problem}`) : undefined}
      />
    </AppModal>
  );
}
