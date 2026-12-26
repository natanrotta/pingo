import { useState } from "react";
import { Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { ScheduleFields } from "@/shared/components/forms/ScheduleFields";
import { SwitchRow } from "@/shared/components/forms/SwitchRow";
import { TextAreaField } from "@/shared/components/forms/TextAreaField";
import { AppModal } from "@/shared/components/ui/AppModal";
import { useNotify } from "@/shared/hooks/useNotify";
import {
  defaultSchedule,
  fromScheduledAt,
  scheduleProblem,
  toScheduledAt,
} from "@/shared/utils/scheduleInput";
import {
  useScheduleMessage,
  useUpdateScheduledMessage,
} from "@/modules/conversations/presentation/hooks/useScheduledMessages";
import type { ScheduledMessage } from "@/modules/conversations/domain/entities/ScheduledMessage";

interface ScheduleMessageModalProps {
  isOpen: boolean;
  onClose: () => void;
  chatId: string;
  /** What the composer holds: the text the modal starts with. */
  initialBody?: string;
  /** The scheduled message being edited; absent schedules a new one. */
  editing?: ScheduledMessage | null;
  /** Characters the chat's channel takes. */
  maxLength: number;
  /** A new one was scheduled (not an edit): the composer drops its draft. */
  onScheduled?: () => void;
}

/**
 * "Agendar mensagem": a text and a date and time, 5 minutes to 90 days ahead,
 * for the open chat. The same modal edits one that waits or that failed. It
 * is mounted when it opens, so it always starts from what it was given.
 */
export function ScheduleMessageModal({
  isOpen,
  onClose,
  chatId,
  initialBody = "",
  editing = null,
  maxLength,
  onScheduled,
}: ScheduleMessageModalProps) {
  const { t } = useTranslation("conversations");
  const { showSuccess } = useNotify();
  const create = useScheduleMessage(chatId);
  const update = useUpdateScheduledMessage(chatId);
  // One that failed is past its time: it starts from a new suggestion.
  const keepsTime = editing?.status === "SCHEDULED";
  const [body, setBody] = useState(editing?.body ?? initialBody);
  const [schedule, setSchedule] = useState(() =>
    editing && keepsTime
      ? fromScheduledAt(editing.scheduledAt)
      : defaultSchedule(),
  );
  const [cancelOnReply, setCancelOnReply] = useState(
    editing?.cancelOnReply ?? false,
  );
  const [touched, setTouched] = useState(false);

  const text = body.trim();
  const at = toScheduledAt(schedule);
  // The time it already has stays valid until it comes.
  const isSameTime = keepsTime && at === editing.scheduledAt;
  const problem = isSameTime ? null : scheduleProblem(schedule);
  const bodyError =
    text === ""
      ? t("scheduled.errors.bodyRequired")
      : body.length > maxLength
        ? t("scheduled.errors.bodyTooLong", { max: maxLength })
        : undefined;
  const isSaving = create.isPending || update.isPending;

  const submit = () => {
    setTouched(true);
    if (bodyError || problem || !at) return;
    const draft = { body: text, scheduledAt: at, cancelOnReply };
    if (editing) {
      update.mutate(
        { id: editing.id, ...draft },
        {
          onSuccess: () => {
            showSuccess(t("scheduled.done.updated"));
            onClose();
          },
        },
      );
      return;
    }
    create.mutate(draft, {
      onSuccess: () => {
        showSuccess(t("scheduled.done.created"));
        onScheduled?.();
        onClose();
      },
    });
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t(editing ? "scheduled.modal.editTitle" : "scheduled.modal.title")}
      description={t("scheduled.modal.description")}
      primaryActionLabel={t(
        editing ? "scheduled.modal.save" : "scheduled.modal.confirm",
      )}
      onPrimaryAction={submit}
      isPrimaryLoading={isSaving}
      size="md"
    >
      <Stack gap="4" data-cy="schedule-message-form">
        <TextAreaField
          label={t("scheduled.modal.body")}
          placeholder={t("composer.placeholder.default")}
          value={body}
          onChange={setBody}
          error={touched ? bodyError : undefined}
          rows={4}
          autoresize
          maxH="240px"
          maxLength={maxLength}
          data-cy="schedule-message-body"
        />
        <ScheduleFields
          value={schedule}
          onChange={setSchedule}
          error={
            touched && problem
              ? t(`scheduled.errors.time_${problem}`)
              : undefined
          }
          dataCy="schedule-message"
        />
        <SwitchRow
          isFlush
          label={t("scheduled.modal.cancelOnReply")}
          hint={t("scheduled.modal.cancelOnReplyHint")}
          checked={cancelOnReply}
          onChange={setCancelOnReply}
        />
      </Stack>
    </AppModal>
  );
}
