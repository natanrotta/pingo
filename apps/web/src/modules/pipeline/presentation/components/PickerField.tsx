import { type ReactNode, useId } from "react";
import { chakra, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { FIELD_HEIGHT, fieldBase } from "@pingo/theme";
import { PopoverContent, PopoverRoot, PopoverTrigger } from "@/components/ui/popover";
import { FiChevronDown } from "@/shared/components/icons";

interface PickerFieldProps {
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What the field shows closed: the choice, or a placeholder. */
  value: ReactNode;
  /** The list (and anything over it, a search) the field opens on. */
  children: ReactNode;
  /** Taller, for a choice on two lines (a contact, an origin). */
  isTall?: boolean;
  isInvalid?: boolean;
  /** The label is only said, not shown: a row whose header names it. */
  isLabelHidden?: boolean;
  "data-cy"?: string;
}

/** A field that opens a list under it, as wide as itself: a select whose
 *  options are more than a word (an avatar, a tile, a dot). */
export function PickerField({
  label,
  open,
  onOpenChange,
  value,
  children,
  isTall = false,
  isInvalid = false,
  isLabelHidden = false,
  "data-cy": dataCy,
}: PickerFieldProps) {
  const labelId = useId();
  return (
    <Stack gap="1.5" minW={0}>
      <Text id={labelId} srOnly={isLabelHidden} fontSize="sm" fontWeight="medium" color="text.secondary">
        {label}
      </Text>
      <PopoverRoot
        open={open}
        onOpenChange={({ open: next }) => onOpenChange(next)}
        // Inside the modal (its focus trap), fixed so its scroll does not clip it.
        positioning={{ placement: "bottom-start", gutter: 6, sameWidth: true, strategy: "fixed" }}
        lazyMount
        unmountOnExit
      >
        <PopoverTrigger asChild>
          <chakra.button
            type="button"
            aria-haspopup="listbox"
            aria-labelledby={labelId}
            aria-invalid={isInvalid || undefined}
            // The same box as the inputs and selects beside it in a form; a
            // tall one holds two lines (a contact's name and e-mail).
            {...fieldBase}
            display="flex"
            alignItems="center"
            gap="2"
            w="full"
            minH={isTall ? "14" : FIELD_HEIGHT}
            px="2.5"
            py="1"
            textAlign="start"
            borderColor={isInvalid ? "status.error.fg" : "border.default"}
            _expanded={{ borderColor: "border.focus", boxShadow: "input-focus" }}
            data-cy={dataCy}
          >
            <Flex flex="1" minW={0} align="center" gap="2.5">
              {value}
            </Flex>
            <Icon boxSize="4" color="text.muted" aria-hidden>
              <FiChevronDown />
            </Icon>
          </chakra.button>
        </PopoverTrigger>
        <PopoverContent
          portalled={false}
          w="var(--reference-width)"
          p="0"
          overflow="hidden"
          borderRadius="xl"
        >
          {children}
        </PopoverContent>
      </PopoverRoot>
    </Stack>
  );
}

interface PickerOptionProps {
  isSelected?: boolean;
  isDisabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
}

/** One choice of a `PickerField`'s list. */
export function PickerOption({ isSelected = false, isDisabled = false, onSelect, children }: PickerOptionProps) {
  return (
    <chakra.button
      type="button"
      role="option"
      aria-selected={isSelected}
      aria-disabled={isDisabled || undefined}
      disabled={isDisabled}
      display="flex"
      alignItems="center"
      gap="3"
      w="full"
      px="3"
      py="1.5"
      borderRadius="lg"
      textAlign="start"
      bg={isSelected ? "bg.emphasized" : undefined}
      _hover={isDisabled ? undefined : { bg: isSelected ? "bg.emphasized" : "bg.muted" }}
      // A contact already in the origin reads as any other, its note says why.
      _disabled={{ cursor: "not-allowed" }}
      _focusVisible={{ outline: "2px solid", outlineColor: "border.focus", outlineOffset: "-2px" }}
      onClick={onSelect}
    >
      {children}
    </chakra.button>
  );
}
