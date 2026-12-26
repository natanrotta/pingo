import { FieldError } from "@/shared/components/forms/FieldError";
import { memo } from "react";
import { Flex, Grid, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { FormField } from "@/shared/components/forms/FormField";
import type { ScheduleInput } from "@/shared/utils/scheduleInput";

interface ScheduleFieldsProps {
  value: ScheduleInput;
  onChange: (value: ScheduleInput) => void;
  /** Said in place of the helper. */
  error?: string;
  /** The fields are `<dataCy>-date` and `<dataCy>-time`. */
  dataCy: string;
}

/** A date and a time, in São Paulo's time, for a schedule (`scheduleInput`
 *  reads them and says what is wrong with them). */
export const ScheduleFields = memo(function ScheduleFields({
  value,
  onChange,
  error,
  dataCy,
}: ScheduleFieldsProps) {
  const { t } = useTranslation("common");
  return (
    <Flex direction="column" gap="1">
      <Grid templateColumns="repeat(2, minmax(0, 1fr))" gap="3">
        <FormField
          type="date"
          label={t("schedule.date")}
          value={value.date}
          onChange={(date) => onChange({ ...value, date })}
          data-cy={`${dataCy}-date`}
        />
        <FormField
          type="time"
          label={t("schedule.time")}
          value={value.time}
          onChange={(time) => onChange({ ...value, time })}
          data-cy={`${dataCy}-time`}
        />
      </Grid>
      {error ? (
        <FieldError fontSize="sm">{error}</FieldError>
      ) : (
        <Text fontSize="xs" color="text.muted">
          {t("schedule.helper")}
        </Text>
      )}
    </Flex>
  );
});
