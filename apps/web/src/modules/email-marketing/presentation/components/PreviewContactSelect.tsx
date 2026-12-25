import { memo, useMemo, useState } from "react";
import { Box, Button, chakra, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  PopoverContent,
  PopoverRoot,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  NO_CAMPAIGN_FILTER,
  useContactsList,
  type Contact,
  type ContactFilter,
} from "@/modules/contacts";
import { FiChevronDown } from "@/shared/components/icons";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { useDebounce } from "@/shared/hooks/useDebounce";

/** The search finds the rest. */
const SHOWN = 20;

const filterOf = (search: string): ContactFilter => ({
  search,
  tagIds: [],
  tagMatch: "any",
  email: "with",
  createdFrom: null,
  createdTo: null,
  campaigns: NO_CAMPAIGN_FILTER,
});

interface PreviewContactSelectProps {
  /** `null`: the signed-in member's own data. */
  value: Contact | null;
  onChange: (contact: Contact | null) => void;
}

/** Whose data the preview shows: the member's, or a contact's with an
 *  e-mail, searched on the server. */
export const PreviewContactSelect = memo(function PreviewContactSelect({
  value,
  onChange,
}: PreviewContactSelectProps) {
  const { t } = useTranslation("emailMarketing");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300).trim();
  const contacts = useContactsList(filterOf(debounced), open, SHOWN);
  const rows = useMemo(
    () => contacts.data?.pages[0]?.contacts ?? [],
    [contacts.data],
  );
  const close = () => {
    setOpen(false);
    setSearch("");
  };
  const options = [
    ...(debounced
      ? []
      : [{ id: "me", name: t("variables.me"), email: null, contact: null }]),
    ...rows.map((contact) => ({ ...contact, contact })),
  ];

  return (
    <PopoverRoot
      open={open}
      onOpenChange={({ open: next }) => (next ? setOpen(true) : close())}
      positioning={{ placement: "bottom-end" }}
      lazyMount
      unmountOnExit
    >
      <PopoverTrigger asChild>
        <Button
          size="xs"
          variant="ghost"
          flexShrink={0}
          data-cy="email-preview-contact"
        >
          {t("variables.previewWith", {
            name: value?.name || value?.email || t("variables.me"),
          })}
          <FiChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent p="0" w="280px" overflow="hidden" portalled={false}>
        <Box p="2" borderBottomWidth="1px" borderColor="border.subtle">
          <FilterBar
            size="sm"
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={t("newCampaign.contactsSearch")}
          />
        </Box>
        <Stack
          role="listbox"
          aria-label={t("variables.previewContact")}
          gap="0"
          p="1"
          maxH="240px"
          overflowY="auto"
        >
          {options.map((option) => (
            <chakra.button
              key={option.id}
              type="button"
              role="option"
              aria-selected={option.contact?.id === value?.id}
              px="2"
              py="1.5"
              textAlign="start"
              borderRadius="7px"
              cursor="pointer"
              _hover={{ bg: "bg.hover" }}
              _focusVisible={{ bg: "bg.hover", outline: "none" }}
              onClick={() => {
                onChange(option.contact);
                close();
              }}
            >
              <Text fontSize="sm" fontWeight="500" truncate>
                {option.name || option.email}
              </Text>
              {option.email ? (
                <Text fontSize="xs" color="text.muted" truncate>
                  {option.email}
                </Text>
              ) : null}
            </chakra.button>
          ))}
          {debounced && rows.length === 0 && !contacts.isFetching ? (
            <Text px="2" py="2" fontSize="sm" color="text.muted">
              {t("variables.noContacts")}
            </Text>
          ) : null}
        </Stack>
      </PopoverContent>
    </PopoverRoot>
  );
});
