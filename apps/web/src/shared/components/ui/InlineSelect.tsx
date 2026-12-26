import { memo, type ReactNode } from "react";
import { Box, chakra, Icon } from "@chakra-ui/react";
import {
  MenuContent,
  MenuRadioItem,
  MenuRadioItemGroup,
  MenuRoot,
  MenuTrigger,
} from "@/components/ui/menu";
import { StatusDot, type StatusTone } from "./StatusBadge";
import { FiChevronDown } from "@/shared/components/icons";

export interface InlineSelectOption<T extends string> {
  value: T;
  label: string;
  /** Before the label. Only the `menu` variant can show it. */
  icon?: ReactNode;
  /** Status marker in the menu. Omit for the unfiltered option. */
  tone?: StatusTone;
}

interface InlineSelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: InlineSelectOption<T>[];
  ariaLabel: string;
  dataCy?: string;
  /** `menu` when the options have icons: a native option is only text. */
  variant?: "native" | "menu";
  /** FilterMenu supplies the outlined trigger when the menu sits outside a field. */
  trigger?: ReactNode;
  portalled?: boolean;
}

/**
 * A borderless select that sits inside another control's chrome (the
 * `FilterBar`'s status picker). It is a `chakra.select` rather than the
 * `NativeSelectField` snippet on purpose: that snippet brings its own border
 * and height, which would draw a second box inside the bar.
 */
function InlineSelectComponent<T extends string>({
  variant = "native",
  ...props
}: InlineSelectProps<T>) {
  return variant === "menu" ? (
    <MenuSelect {...props} />
  ) : (
    <NativeSelect {...props} />
  );
}

type VariantProps<T extends string> = Omit<InlineSelectProps<T>, "variant">;

function NativeSelect<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  dataCy,
}: VariantProps<T>) {
  return (
    <Box position="relative" display="flex" alignItems="center" h="100%">
      <chakra.select
        data-cy={dataCy}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        appearance="none"
        border="0"
        outline="none"
        bg="transparent"
        h="100%"
        pl={3}
        pr={8}
        color="text.secondary"
        fontSize="xs"
        cursor="pointer"
        transition="color 150ms ease"
        _hover={{ color: "text.primary" }}
      >
        {options.map((option) => (
          <chakra.option key={option.value} value={option.value}>
            {option.label}
          </chakra.option>
        ))}
      </chakra.select>
      <Icon
        boxSize={3}
        color="text.muted"
        position="absolute"
        right={3}
        pointerEvents="none"
      >
        <FiChevronDown />
      </Icon>
    </Box>
  );
}

function MenuSelect<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  dataCy,
  trigger,
  portalled,
}: VariantProps<T>) {
  const selected = options.find((option) => option.value === value);

  return (
    <MenuRoot positioning={trigger ? { placement: "bottom-end" } : undefined}>
      <MenuTrigger asChild>
        {trigger ?? (
          <chakra.button
            type="button"
            data-cy={dataCy}
            aria-label={
              selected ? `${ariaLabel}: ${selected.label}` : ariaLabel
            }
            display="flex"
            alignItems="center"
            gap={1.5}
            h="100%"
            maxW="140px"
            px={3}
            color="text.secondary"
            fontSize="xs"
            cursor="pointer"
            transition="color 150ms ease"
            _hover={{ color: "text.primary" }}
            _focusVisible={{
              outline: "2px solid",
              outlineColor: "border.focus",
              outlineOffset: "-2px",
            }}
          >
            {selected?.icon}
            <chakra.span truncate>{selected?.label}</chakra.span>
            <Icon boxSize={3} color="text.muted" flexShrink={0}>
              <FiChevronDown />
            </Icon>
          </chakra.button>
        )}
      </MenuTrigger>
      <MenuContent
        portalled={portalled}
        {...(trigger
          ? { minW: "220px", p: "1.5", borderRadius: "xl" }
          : { maxH: "320px", maxW: "280px" })}
      >
        <MenuRadioItemGroup
          value={value}
          // Only offered values reach here.
          onValueChange={(details) => onChange(details.value as T)}
        >
          {options.map((option) => (
            <MenuRadioItem
              key={option.value}
              value={option.value}
              {...(trigger && {
                minH: "9",
                px: "2.5",
                gap: "2.5",
                borderRadius: "lg",
                fontSize: "sm",
              })}
            >
              {option.tone ? (
                <StatusDot tone={option.tone} />
              ) : trigger && option.icon ? (
                <chakra.span display="inline-flex" flexShrink={0} aria-hidden>
                  {option.icon}
                </chakra.span>
              ) : (
                option.icon
              )}
              <chakra.span truncate>{option.label}</chakra.span>
            </MenuRadioItem>
          ))}
        </MenuRadioItemGroup>
      </MenuContent>
    </MenuRoot>
  );
}

export const InlineSelect = memo(
  InlineSelectComponent,
) as typeof InlineSelectComponent;
