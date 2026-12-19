import { FIELD_HEIGHT } from "@pingo/theme";
import { memo, useId, useMemo, useRef, useState } from "react";
import { Box, chakra, Flex, Icon, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Field } from "@/components/ui/field";
import {
  PopoverAnchor,
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  countryOptions,
  dialCodeOf,
  filterCountries,
  flagOf,
} from "@/modules/contacts/presentation/utils/countries";
import { moveOptionFocus } from "@/modules/contacts/presentation/utils/optionFocus";
import {
  BR_PHONE_PLACEHOLDER,
  formatNational,
  readTypedPhone,
  type TypedPhone,
} from "@/modules/contacts/presentation/utils/phoneInput";
import { FiCheck, FiChevronDown } from "@/shared/components/icons";
import { FilterBar } from "@/shared/components/ui/FilterBar";

interface PhoneInputProps {
  label: string;
  /** ISO 3166 region the number is read in (`BR`). */
  country: string;
  /** The national number, as the field shows it. */
  number: string;
  onChange: (phone: TypedPhone) => void;
  error?: string;
}

/**
 * A phone in one field: the country on the left (its flag and code; a click
 * opens the list of countries to search), then the number. A Brazilian number
 * gets its mask as it is typed; any other country keeps only the digits. A
 * number typed or pasted with `+` switches to its own country.
 */
export const PhoneInput = memo(function PhoneInput({
  label,
  country,
  number,
  onChange,
  error,
}: PhoneInputProps) {
  const { t, i18n } = useTranslation("contacts");
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  // The list opens on its search.
  const searchRef = useRef<HTMLDivElement>(null);
  const searchOf = () => searchRef.current?.querySelector("input") ?? null;
  const countries = useMemo(
    () => countryOptions(i18n.language, "BR"),
    [i18n.language],
  );
  const shown = useMemo(
    () => filterCountries(countries, search),
    [countries, search],
  );
  const current = countries.find(({ value }) => value === country);

  const changeOpen = (open: boolean) => {
    setOpen(open);
    if (!open) setSearch("");
  };
  const pick = (next: string) => {
    onChange({ country: next, number: formatNational(number, next) });
    changeOpen(false);
    inputRef.current?.focus();
  };

  return (
    <Field
      invalid={Boolean(error)}
      label={label}
      errorText={error}
      id={inputId}
    >
      <PopoverRoot
        open={isOpen}
        onOpenChange={({ open }) => changeOpen(open)}
        positioning={{ placement: "bottom-start" }}
        initialFocusEl={searchOf}
        lazyMount
        unmountOnExit
      >
        <PopoverAnchor asChild>
          <Flex
            data-cy="phone-input"
            data-invalid={error ? "" : undefined}
            align="center"
            w="full"
            h={FIELD_HEIGHT}
            bg="bg.surface"
            borderWidth="1px"
            borderColor={error ? "status.error.fg" : "border.default"}
            borderRadius="md"
            transition="border-color 150ms ease, box-shadow 150ms ease"
            _hover={{ borderColor: error ? "status.error.fg" : "border.strong" }}
            _focusWithin={{
              borderColor: error ? "status.error.fg" : "border.focus",
              boxShadow: error ? "input-error" : "input-focus",
            }}
          >
            <PopoverTrigger asChild>
              <chakra.button
                type="button"
                aria-label={t("phone.country", {
                  country: current?.name ?? country,
                })}
                data-cy="phone-country"
                display="flex"
                alignItems="center"
                gap="1.5"
                h="full"
                ps="2.5"
                pe="2"
                flexShrink={0}
                borderStartRadius="md"
                color="text.primary"
                fontSize={{ base: "16px", md: "sm" }}
                transition="background-color 150ms ease"
                _hover={{ bg: "bg.hover" }}
                _focusVisible={{ bg: "bg.hover", outline: "none" }}
              >
                <chakra.span aria-hidden>{flagOf(country)}</chakra.span>
                <chakra.span textStyle="numeric">
                  {current?.dialCode ?? dialCodeOf(country)}
                </chakra.span>
                <Icon boxSize={3} color="text.muted" aria-hidden>
                  <FiChevronDown />
                </Icon>
              </chakra.button>
            </PopoverTrigger>
            <Box
              aria-hidden
              alignSelf="center"
              h="50%"
              w="1px"
              bg="border.default"
              flexShrink={0}
            />
            {/* F-H6 exception: the number sits inside the field's own chrome,
                beside the country, so it is a bare input (as in FilterBar). */}
            <chakra.input
              ref={inputRef}
              id={inputId}
              aria-invalid={error ? true : undefined}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              data-cy="phone-number"
              value={number}
              onChange={(event) =>
                onChange(readTypedPhone(event.target.value, country))
              }
              placeholder={
                country === "BR"
                  ? BR_PHONE_PLACEHOLDER
                  : t("phone.numberPlaceholder")
              }
              maxLength={40}
              flex="1"
              minW={0}
              h="full"
              px="2.5"
              border="0"
              outline="none"
              bg="transparent"
              color="text.primary"
              textStyle="numeric"
              fontSize={{ base: "16px", md: "sm" }}
              _placeholder={{ color: "text.placeholder" }}
            />
          </Flex>
        </PopoverAnchor>
        {/* Inside the modal, which hides what is outside it. */}
        <PopoverContent
          portalled={false}
          w="var(--reference-width)"
          minW="260px"
          maxW="360px"
          p="0"
          overflow="hidden"
        >
          <Box onKeyDown={moveOptionFocus}>
            <Box p="2" borderBottomWidth="1px" borderColor="border.subtle" ref={searchRef}>
              <FilterBar
                size="sm"
                searchValue={search}
                onSearchChange={setSearch}
                searchPlaceholder={t("phone.search")}
                searchLabel={t("phone.searchLabel")}
              />
            </Box>
            <Box
              role="listbox"
              aria-label={t("phone.countries")}
              maxH="240px"
              overflowY="auto"
              p="1"
            >
              {shown.length === 0 ? (
                <Text px="2.5" py="2" fontSize="sm" color="text.muted">
                  {t("phone.noResults")}
                </Text>
              ) : (
                shown.map((option) => {
                  const isChosen = option.value === country;
                  return (
                    <chakra.button
                      key={option.value}
                      type="button"
                      role="option"
                      aria-selected={isChosen}
                      onClick={() => pick(option.value)}
                      display="flex"
                      alignItems="center"
                      gap="2.5"
                      w="full"
                      minH="8"
                      px="2.5"
                      borderRadius="7px"
                      fontSize="sm"
                      textAlign="start"
                      color="text.primary"
                      bg={isChosen ? "bg.muted" : undefined}
                      transition="background-color 100ms ease"
                      _hover={{ bg: "bg.hover" }}
                      _focusVisible={{ bg: "bg.hover", outline: "none" }}
                    >
                      <chakra.span aria-hidden>{option.flag}</chakra.span>
                      <chakra.span flex="1" truncate>
                        {option.name}
                      </chakra.span>
                      <chakra.span
                        textStyle="numeric"
                        fontSize="xs"
                        color="text.muted"
                      >
                        {option.dialCode}
                      </chakra.span>
                      {isChosen ? (
                        <Icon boxSize={3.5} aria-hidden>
                          <FiCheck />
                        </Icon>
                      ) : null}
                    </chakra.button>
                  );
                })
              )}
            </Box>
          </Box>
        </PopoverContent>
      </PopoverRoot>
    </Field>
  );
});
