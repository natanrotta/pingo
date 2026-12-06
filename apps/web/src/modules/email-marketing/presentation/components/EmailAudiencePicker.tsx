import { useMemo, useState } from "react";
import { Box, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { EMAIL_CAMPAIGN_LIMITS } from "@pingo/shared-types";
import { Checkbox } from "@/components/ui/checkbox";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { SegmentedControl } from "@/shared/components/ui/SegmentedControl";
import {
  LoadMoreFooter,
  TagsFilterMenu,
  useContactsList,
  useTags,
  type Contact,
  type ContactFilter,
} from "@/modules/contacts";
import { useEmailAbTaken } from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import type { WizardAudience } from "@/modules/email-marketing/presentation/utils/campaignWizard";

interface EmailAudiencePickerProps {
  value: WizardAudience;
  onChange: (value: WizardAudience) => void;
  /** The test the campaign is a variation of: its other variations' contacts
   *  are shown disabled. */
  abTestId: string | null;
  error?: string;
}

/** Why a contact cannot be ticked: no e-mail, or another variation has it. */
function blockOf(
  contact: Contact,
  taken: ReadonlyMap<string, string>,
): { key: string; values?: Record<string, string> } | null {
  if (!contact.email) return { key: "audience.noEmail" };
  const label = taken.get(contact.id);
  return label ? { key: "audience.inVariation", values: { label } } : null;
}

/**
 * Step 3 of the wizard: every contact that matches a search and tags (any or
 * all), or the ones ticked, with the contacts list's own filters. A contact
 * without an e-mail, or already in another variation of the test, is shown
 * disabled with the reason.
 */
export function EmailAudiencePicker({
  value,
  onChange,
  abTestId,
  error,
}: EmailAudiencePickerProps) {
  const { t } = useTranslation("emailMarketing");
  const [search, setSearch] = useState(value.search);
  const { data: tags = [] } = useTags();
  const filter = useMemo<ContactFilter>(
    () => ({
      search: search.trim(),
      tagIds: value.tagIds,
      tagMatch: value.tagMatch,
      email: "any",
      createdFrom: null,
      createdTo: null,
    }),
    [search, value.tagIds, value.tagMatch],
  );
  const list = useContactsList(filter);
  const contacts = useMemo(
    () => list.data?.pages.flatMap((page) => page.contacts) ?? [],
    [list.data],
  );
  const ids = useMemo(() => contacts.map((c) => c.id).slice(0, 100), [contacts]);
  const { data: takenData } = useEmailAbTaken(abTestId, ids, null);
  const taken = useMemo(
    () => new Map((takenData?.taken ?? []).map((row) => [row.contactId, row.label])),
    [takenData],
  );
  const picked = useMemo(() => new Set(value.contactIds), [value.contactIds]);

  const changeSearch = (next: string) => {
    setSearch(next);
    onChange({ ...value, search: next });
  };
  const toggleTag = (tagId: string) =>
    onChange({
      ...value,
      tagIds: value.tagIds.includes(tagId)
        ? value.tagIds.filter((id) => id !== tagId)
        : [...value.tagIds, tagId],
    });
  const toggleContact = (id: string) =>
    onChange({
      ...value,
      contactIds: picked.has(id)
        ? value.contactIds.filter((c) => c !== id)
        : [...value.contactIds, id],
    });

  return (
    <Flex direction="column" gap="3">
      <SegmentedControl<WizardAudience["mode"]>
        ariaLabel={t("audience.mode")}
        value={value.mode}
        onChange={(mode) => onChange({ ...value, mode })}
        options={[
          { value: "filter", label: t("audience.modeFilter") },
          { value: "contacts", label: t("audience.modeContacts") },
        ]}
      />
      <Text fontSize="sm" color="text.secondary">
        {value.mode === "filter"
          ? t("audience.filterHelper")
          : t("audience.contactsHelper", {
              count: value.contactIds.length,
              max: EMAIL_CAMPAIGN_LIMITS.maxContactIds,
            })}
      </Text>
      <FilterBar
        searchValue={search}
        onSearchChange={changeSearch}
        searchPlaceholder={t("audience.search")}
        trailing={
          <TagsFilterMenu
            tags={tags}
            tagIds={value.tagIds}
            tagMatch={value.tagMatch}
            onToggle={toggleTag}
            onMatchChange={(tagMatch) => onChange({ ...value, tagMatch })}
            onClear={() => onChange({ ...value, tagIds: [] })}
          />
        }
      />
      {error ? (
        <Text fontSize="sm" color="status.error.fg" role="alert">
          {error}
        </Text>
      ) : null}
      <Box
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="lg"
        maxH="420px"
        overflowY="auto"
        data-cy="email-audience-contacts"
      >
        {contacts.length === 0 && !list.isPending ? (
          <Text px="4" py="6" fontSize="sm" color="text.muted">
            {t("audience.none")}
          </Text>
        ) : null}
        {contacts.map((contact) => {
          const block = blockOf(contact, taken);
          return (
            <Flex
              key={contact.id}
              align="center"
              gap="3"
              px="4"
              py="2.5"
              borderBottomWidth="1px"
              borderColor="border.subtle"
              opacity={block ? 0.6 : 1}
              data-cy="email-audience-row"
            >
              {value.mode === "contacts" ? (
                <Checkbox
                  size="sm"
                  colorPalette="brand"
                  checked={picked.has(contact.id)}
                  disabled={Boolean(block)}
                  onCheckedChange={() => toggleContact(contact.id)}
                  inputProps={{ "aria-label": contact.name }}
                />
              ) : null}
              <Flex direction="column" minW={0} flex="1">
                <Text fontSize="sm" fontWeight="500" truncate>
                  {contact.name}
                </Text>
                <Text fontSize="xs" color="text.muted" truncate>
                  {contact.email ?? "—"}
                </Text>
              </Flex>
              {block ? (
                <Text fontSize="xs" color="text.muted" flexShrink={0}>
                  {t(block.key, block.values)}
                </Text>
              ) : null}
            </Flex>
          );
        })}
        {list.hasNextPage ? (
          <LoadMoreFooter
            isLoading={list.isFetchingNextPage}
            onLoadMore={() => void list.fetchNextPage()}
          />
        ) : null}
      </Box>
    </Flex>
  );
}
