import { useMemo, useState } from "react";
import { Box, Flex, Spinner, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { type Contact, LoadMoreFooter, useContactsList } from "@/modules/contacts";
import { usePipelineContacts } from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import {
  CONTACT_PAGE_SIZE,
  contactSearchFilter,
} from "@/modules/pipeline/presentation/utils/contactPicker";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { ContactLine } from "./ContactLine";
import { PickerField, PickerOption } from "./PickerField";

interface ContactPickerProps {
  /** The origin the deal goes in: a contact already there is not offered. */
  pipelineId: string;
  originName: string;
  value: Contact | null;
  onChange: (contact: Contact) => void;
  isInvalid?: boolean;
}

/** The contact of a new deal: a field that opens the base, searched on the
 *  server and read 20 at a time as the list scrolls. */
export function ContactPicker({ pipelineId, originName, value, onChange, isInvalid }: ContactPickerProps) {
  const { t } = useTranslation("pipeline");
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300).trim();
  const contacts = useContactsList(contactSearchFilter(debounced), open, CONTACT_PAGE_SIZE);
  const rows = useMemo(
    () => contacts.data?.pages.flatMap((page) => page.contacts) ?? [],
    [contacts.data],
  );
  const pageIds = useMemo(
    () => contacts.data?.pages.map((page) => page.contacts.map((row) => row.id)) ?? [],
    [contacts.data],
  );
  const inOrigin = usePipelineContacts(pipelineId, pageIds);

  return (
    <PickerField
      label={t("deals.create.contact")}
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch("");
      }}
      isTall={value !== null}
      isInvalid={isInvalid}
      value={
        value ? (
          <ContactLine contact={value} />
        ) : (
          <Text fontSize="sm" color="text.muted">
            {t("deals.create.contactPlaceholder")}
          </Text>
        )
      }
      data-cy="pipeline-deal-contact"
    >
      <Box p="2.5" borderBottomWidth="1px" borderColor="border.subtle">
        <FilterBar
          size="sm"
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder={t("deals.create.contactSearch")}
        />
      </Box>
      <Stack
        role="listbox"
        aria-label={t("deals.create.contact")}
        gap="0.5"
        p="1.5"
        // About five contacts in view, the rest by scroll; never a blank band.
        minH="24"
        maxH="276px"
        overflowY="auto"
        data-cy="pipeline-deal-contact-options"
      >
        {contacts.isPending ? (
          <Flex justify="center" align="center" flex="1" minH="20">
            <Spinner size="sm" color="text.muted" />
          </Flex>
        ) : rows.length === 0 ? (
          <Flex justify="center" align="center" flex="1" minH="20">
            <Text fontSize="sm" color="text.muted">
              {t("deals.create.noContacts")}
            </Text>
          </Flex>
        ) : (
          rows.map((row) => {
            const isIn = inOrigin.has(row.id);
            return (
              <PickerOption
                key={row.id}
                isSelected={row.id === value?.id}
                isDisabled={isIn}
                onSelect={() => {
                  onChange(row);
                  setOpen(false);
                  setSearch("");
                }}
              >
                <ContactLine
                  size="sm"
                  contact={row}
                  note={isIn ? t("deals.create.alreadyIn", { origin: originName }) : undefined}
                />
              </PickerOption>
            );
          })
        )}
        {contacts.hasNextPage ? (
          <LoadMoreFooter
            isLoading={contacts.isFetchingNextPage}
            onLoadMore={() => void contacts.fetchNextPage()}
          />
        ) : null}
      </Stack>
    </PickerField>
  );
}
