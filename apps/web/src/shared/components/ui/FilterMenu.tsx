import { memo, type ReactNode } from "react";
import { Button, chakra, Icon } from "@chakra-ui/react";
import {
  MenuContent,
  MenuRadioItem,
  MenuRadioItemGroup,
  MenuRoot,
  MenuTrigger,
} from "@/components/ui/menu";
import { StatusDot, type StatusTone } from "./StatusBadge";
import { FiChevronDown, type IconType } from "@/shared/components/icons";

export interface FilterMenuOption<T extends string> {
  value: T;
  label: string;
  /** Omit for the unfiltered option. */
  tone?: StatusTone;
  icon?: ReactNode;
}

interface FilterMenuProps<T extends string> {
  /** What it filters ("Canal"): the button's text while nothing is chosen. */
  label: string;
  /** What it filters, drawn before the text: every filter has one. */
  icon: IconType;
  value: T;
  /** The option that filters nothing out ("Todos"). */
  allValue: T;
  options: FilterMenuOption<T>[];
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
    <MenuRoot positioning={{ placement: "bottom-end" }}>
      <MenuTrigger asChild>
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
      </MenuTrigger>
      <MenuContent minW="220px" p="1.5" borderRadius="xl" portalled={portalled}>
        <MenuRadioItemGroup
          value={value}
          // Only offered values reach here.
          onValueChange={(details) => onChange(details.value as T)}
        >
          {options.map((option) => (
            <MenuRadioItem
              key={option.value}
              value={option.value}
              minH="9"
              px="2.5"
              gap="2.5"
              borderRadius="lg"
              fontSize="sm"
            >
              {option.tone ? (
                <StatusDot tone={option.tone} />
              ) : option.icon ? (
                <chakra.span display="inline-flex" flexShrink={0} aria-hidden>
                  {option.icon}
                </chakra.span>
              ) : null}
              <chakra.span truncate>{option.label}</chakra.span>
            </MenuRadioItem>
          ))}
        </MenuRadioItemGroup>
      </MenuContent>
    </MenuRoot>
  );
}

export const FilterMenu = memo(
  FilterMenuComponent,
) as typeof FilterMenuComponent;
