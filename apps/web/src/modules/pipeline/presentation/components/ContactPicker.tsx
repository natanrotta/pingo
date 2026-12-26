import { LoadingIndicator } from "@/shared/components/ui/LoadingIndicator";
import { retryDeadline } from "@/core/errors/AppError";
import { LoadMoreFooter } from "@/shared/components/ui/LoadMoreFooter";
import { useMemo, useRef, useState } from "react";
import { Box, Button, Flex, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useFeature } from "@/core/access/FeatureContext";
import { FiPlus } from "@/shared/components/icons";
import {
  ContactModal,
  type Contact,
  type TagWithCount,
  useContactsList,
} from "@/modules/contacts";
import {
  CONTACT_PAGE_SIZE,
  contactSearchFilter,
} from "@/modules/pipeline/presentation/utils/contactPicker";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { ContactLine } from "./ContactLine";
import { PickerField, PickerOption } from "./PickerField";

interface ContactPickerProps {
  tags: TagWithCount[];
  value: Contact | null;
  onChange: (contact: Contact) => void;
  isInvalid?: boolean;
}

/** The contact of a new deal: a field that opens the base, searched on the
 *  server and read 20 at a time as the list scrolls. */
export function ContactPicker({
  tags,
  value,
  onChange,
  isInvalid,
}: ContactPickerProps) {
  const { t } = useTranslation("pipeline");
  const canCreate = useFeature("CONTACTS");
  const pending = useRef<string | undefined>(undefined);
  const [draft, setDraft] = useState<string>();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300).trim();
  const contacts = useContactsList(
    contactSearchFilter(debounced),
    open,
    CONTACT_PAGE_SIZE,
  );
  const rows = useMemo(
    () => contacts.data?.pages.flatMap((page) => page.contacts) ?? [],
    [contacts.data],
  );

  return (
    <>
      <PickerField
        label={t("deals.create.contact")}
        open={open}
        // Wait for the picker to restore focus before opening the dialog.
        onExitComplete={() => {
          if (pending.current === undefined) return;
          setDraft(pending.current);
          pending.current = undefined;
        }}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setSearch("");
        }}
        isInvalid={isInvalid}
        value={
          value ? (
            <ContactLine contact={value} size="sm" note={false} />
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
              <LoadingIndicator size="sm" muted />
            </Flex>
          ) : rows.length === 0 ? (
            <Flex justify="center" align="center" flex="1" minH="20">
              <Text fontSize="sm" color="text.muted">
                {t("deals.create.noContacts")}
              </Text>
            </Flex>
          ) : (
            // A contact may have any number of deals in the origin: all offered.
            rows.map((row) => (
              <PickerOption
                key={row.id}
                isSelected={row.id === value?.id}
                onSelect={() => {
                  onChange(row);
                  setOpen(false);
                  setSearch("");
                }}
              >
                <ContactLine size="sm" contact={row} />
              </PickerOption>
            ))
          )}
          {contacts.hasNextPage ? (
            <LoadMoreFooter
              failed={contacts.isFetchNextPageError}
              retryAt={retryDeadline(contacts)}
              isLoading={contacts.isFetching || contacts.isPlaceholderData}
              onLoadMore={() => void contacts.fetchNextPage()}
            />
          ) : null}
        </Stack>
        {canCreate && (
          <Box p="1" borderTopWidth="1px" borderColor="border.subtle">
            <Button
              type="button"
              variant="ghost"
              w="full"
              justifyContent="flex-start"
              onClick={() => {
                pending.current = search.trim();
                setOpen(false);
                setSearch("");
              }}
            >
              <FiPlus aria-hidden />
              {t("contacts:form.create")}
            </Button>
          </Box>
        )}
      </PickerField>
      {canCreate && draft !== undefined && (
        <ContactModal
          isOpen
          contact={null}
          tags={tags}
          areTagsLoaded={false}
          initialSearch={draft}
          onCreated={onChange}
          onClose={() => setDraft(undefined)}
        />
      )}
    </>
  );
}
