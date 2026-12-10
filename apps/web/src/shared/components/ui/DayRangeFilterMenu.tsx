import { memo } from "react";
import { Button, Icon } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/menu";
import { FiCalendar, FiChevronDown } from "@/shared/components/icons";
import { DayRangeCalendar } from "@/shared/components/ui/DayRangeCalendar";
import { formatShortDate } from "@/shared/utils/date";
import { startOfDay } from "@/shared/utils/dayRange";

interface DayRangeFilterMenuProps {
  /** What it filters ("Criado em"): the button's text while no day is on. */
  label: string;
  /** `YYYY-MM-DD`, or null when that end is open. */
  from: string | null;
  to: string | null;
  onChange: (from: string, to: string) => void;
  onClear: () => void;
  dataCy?: string;
}

const dayText = (day: string) => formatShortDate(startOfDay(day).toISOString());

/** A filter by days: a range on a calendar. While one is on, the button says
 *  it. */
export const DayRangeFilterMenu = memo(function DayRangeFilterMenu({
  label: filterLabel,
  from,
  to,
  onChange,
  onClear,
  dataCy,
}: DayRangeFilterMenuProps) {
  const { t } = useTranslation("common");
  const isActive = from !== null || to !== null;
  const label =
    from && to
      ? from === to
        ? dayText(from)
        : t("filter.range", {
            from: dayText(from < to ? from : to),
            to: dayText(from < to ? to : from),
          })
      : from
        ? t("filter.since", { day: dayText(from) })
        : to
          ? t("filter.until", { day: dayText(to) })
          : filterLabel;

  return (
    <MenuRoot positioning={{ placement: "bottom-end" }} closeOnSelect={false}>
      <MenuTrigger asChild>
        <Button
          variant="outline"
          data-cy={dataCy}
          data-active={isActive || undefined}
          aria-label={isActive ? `${filterLabel}: ${label}` : filterLabel}
          borderColor={isActive ? "border.brand" : undefined}
          bg={isActive ? "bg.brand.subtle" : undefined}
          color={isActive ? "text.brand" : undefined}
        >
          <Icon boxSize={3.5} color="text.muted" aria-hidden>
            <FiCalendar />
          </Icon>
          {label}
          <Icon boxSize={3.5} color="text.muted" aria-hidden>
            <FiChevronDown />
          </Icon>
        </Button>
      </MenuTrigger>
      <MenuContent w="280px">
        <DayRangeCalendar
          from={from}
          to={to}
          onChange={onChange}
          ariaLabel={filterLabel}
          dataCy={dataCy ? `${dataCy}-calendar` : undefined}
        />
        <MenuSeparator />
        <MenuItem
          value="clear"
          onClick={onClear}
          disabled={!isActive}
          justifyContent="center"
          color="text.secondary"
        >
          {t("filter.clear")}
        </MenuItem>
      </MenuContent>
    </MenuRoot>
  );
});
