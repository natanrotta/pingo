import { DatePicker } from "@chakra-ui/react";

/** Shared by the single-day field and the date range filter. */
export function CalendarContent({ gap }: { gap?: string }) {
  return (
    <DatePicker.Content
      unstyled
      w="full"
      display="flex"
      flexDirection="column"
      gap={gap}
    >
      <DatePicker.View view="day">
        <DatePicker.Header />
        <DatePicker.DayTable />
      </DatePicker.View>
      <DatePicker.View view="month">
        <DatePicker.Header />
        <DatePicker.MonthTable />
      </DatePicker.View>
      <DatePicker.View view="year">
        <DatePicker.Header />
        <DatePicker.YearTable />
      </DatePicker.View>
    </DatePicker.Content>
  );
}
