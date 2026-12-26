import { memo } from "react";
import { Button, Icon } from "@chakra-ui/react";
import { InlineSelect, type InlineSelectOption } from "./InlineSelect";
import { FiChevronDown, type IconType } from "@/shared/components/icons";

export type { InlineSelectOption as FilterMenuOption } from "./InlineSelect";

interface FilterMenuProps<T extends string> {
  /** What it filters ("Canal"): the button's text while nothing is chosen. */
  label: string;
  /** What it filters, drawn before the text: every filter has one. */
  icon: IconType;
  value: T;
  /** The option that filters nothing out ("Todos"). */
  allValue: T;
  options: InlineSelectOption<T>[];
  onChange: (value: T) => void;
  dataCy?: string;
  /** `false` inside a modal: the list renders in the dialog, not over it. */
  portalled?: boolean;
}

/**
 * A filter of a page header: a button with a menu of choices. While a choice
 * other than "all" is on, the button names it and carries an ink edge, so the
 * filter in force reads at a glance.
 */
function FilterMenuComponent<T extends string>({
  label,
  icon: FilterIcon,
  value,
  allValue,
  options,
  onChange,
  dataCy,
  portalled = true,
}: FilterMenuProps<T>) {
  const selected = options.find((option) => option.value === value);
  const isActive = value !== allValue && selected !== undefined;

  return (
    <InlineSelect
      variant="menu"
      ariaLabel={label}
      value={value}
      options={options}
      onChange={onChange}
      portalled={portalled}
      trigger={
        <Button
          variant="outline"
          data-cy={dataCy}
          data-active={isActive || undefined}
          aria-label={selected ? `${label}: ${selected.label}` : label}
          borderColor={isActive ? "border.brand" : undefined}
          bg={isActive ? "bg.brand.subtle" : undefined}
          color={isActive ? "text.brand" : undefined}
        >
          <Icon
            boxSize={3.5}
            color={isActive ? "inherit" : "text.muted"}
            aria-hidden
          >
            <FilterIcon />
          </Icon>
          {isActive ? selected.label : label}
          <Icon boxSize={3.5} color="text.muted" aria-hidden>
            <FiChevronDown />
          </Icon>
        </Button>
      }
    />
  );
}

export const FilterMenu = memo(
  FilterMenuComponent,
) as typeof FilterMenuComponent;
