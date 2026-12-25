import { useRef, useState } from "react";
import {
  Box,
  DatePicker,
  IconButton,
  Input,
  parseDate,
} from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Field } from "@/components/ui/field";
import {
  PopoverAnchor,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/ui/popover";
import { FiCalendar } from "@/shared/components/icons";
import { isDay } from "../utils/fieldValue";

interface DateFieldInputProps {
  label: string;
  error?: string;
  required?: boolean;
  value: string;
  onChange: (value: string | null) => void;
}

/** Keep partial input visible for validation. Only complete dates are converted
 * to the API's calendar date, without passing through the local time zone. */
function readDay(input: string, monthFirst: boolean) {
  if (!input) return null;
  const parts = /^(\d{2})\/?(\d{2})\/?(\d{4})$/.exec(input);
  if (!parts) return input;
  const [, first, second, year] = parts;
  const iso = monthFirst
    ? `${year}-${first}-${second}`
    : `${year}-${second}-${first}`;
  return isDay(iso) ? iso : input;
}

export function DateFieldInput({
  label,
  required,
  error,
  value,
  onChange,
}: DateFieldInputProps) {
  const { t, i18n } = useTranslation("customFields");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const monthFirst = i18n.language.startsWith("en");
  const day = isDay(value) ? parseDate(value) : null;
  const [year, month, date] = value.split("-");
  const display = day
    ? (monthFirst ? [month, date, year] : [date, month, year]).join("/")
    : value;
  return (
    <Field
      label={label}
      required={required}
      invalid={!!error}
      errorText={error}
    >
      <PopoverRoot
        open={open}
        onOpenChange={({ open }) => setOpen(open)}
        autoFocus={false}
        positioning={{
          placement: "bottom-start",
          strategy: "fixed",
          gutter: 6,
          hideWhenDetached: true,
        }}
        portalled={false}
        lazyMount
        unmountOnExit
        onInteractOutside={(event) => {
          if (event.detail.originalEvent.target === input.current)
            event.preventDefault();
        }}
      >
        <PopoverAnchor asChild>
          <Box position="relative" w="full">
            <Input
              ref={input}
              value={display}
              pe="9"
              inputMode="numeric"
              maxLength={10}
              autoComplete="off"
              placeholder={t("fields.datePlaceholder")}
              aria-expanded={open}
              aria-haspopup="dialog"
              onChange={(event) =>
                onChange(readDay(event.target.value, monthFirst))
              }
              onClick={() => setOpen(true)}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") {
                  event.preventDefault();
                  setOpen(true);
                }
                if (event.key === "Enter" && open) {
                  event.preventDefault();
                  setOpen(false);
                }
              }}
            />
            <PopoverTrigger asChild>
              <IconButton
                type="button"
                aria-label={t("fields.calendar")}
                size="xs"
                color="text.muted"
                variant="ghost"
                position="absolute"
                insetEnd="1"
                top="50%"
                translate="0 -50%"
              >
                <FiCalendar />
              </IconButton>
            </PopoverTrigger>
          </Box>
        </PopoverAnchor>
        <PopoverContent
          portalled={false}
          aria-label={t("fields.calendar")}
          p="2"
          w="min(300px, calc(100vw - 32px))"
          overflowY="auto"
          maxH="var(--available-height)"
        >
          <DatePicker.Root
            inline
            size="sm"
            colorPalette="brand"
            locale={i18n.language}
            value={day ? [day] : []}
            onValueChange={({ value: days }) => {
              onChange(days[0]?.toString() ?? null);
              setOpen(false);
              input.current?.focus({ preventScroll: true });
            }}
          >
            <DatePicker.Content
              unstyled
              display="flex"
              flexDirection="column"
              w="full"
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
          </DatePicker.Root>
        </PopoverContent>
      </PopoverRoot>
    </Field>
  );
}
