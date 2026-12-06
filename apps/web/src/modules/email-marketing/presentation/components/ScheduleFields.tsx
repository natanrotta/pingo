import { memo } from "react";
import { Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FormField } from "@/shared/components/forms/FormField";
import type { ScheduleInput } from "@/modules/email-marketing/presentation/utils/scheduleInput";

/** A date and a time, in São Paulo's time, for a campaign's schedule. */
export const ScheduleFields = memo(function ScheduleFields({
  value,
  onChange,
  error,
}: {
  value: ScheduleInput;
  onChange: (value: ScheduleInput) => void;
  error?: string;
}) {
  const { t } = useTranslation("emailMarketing");
  return (
    <Flex direction="column" gap="1">
      <Flex gap="3" wrap="wrap">
        <FormField
          type="date"
          label={t("schedule.date")}
          value={value.date}
          onChange={(date) => onChange({ ...value, date })}
          data-cy="email-schedule-date"
          flex="1"
        />
        <FormField
          type="time"
          label={t("schedule.time")}
          value={value.time}
          onChange={(time) => onChange({ ...value, time })}
          data-cy="email-schedule-time"
          flex="1"
        />
      </Flex>
      {error ? (
        <Text fontSize="sm" color="status.error.fg" role="alert">
          {error}
        </Text>
      ) : (
        <Text fontSize="xs" color="text.muted">
          {t("schedule.helper")}
        </Text>
      )}
    </Flex>
  );
});
