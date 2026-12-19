import { retryDeadline } from "@/core/errors/AppError";
import { LoadMoreFooter } from "@/shared/components/ui/LoadMoreFooter";
import { memo, useMemo } from "react";
import { Box, chakra, Flex, Icon, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import {
  canHaveRecipients,
  CampaignsFilterMenu,
  TagChip,
  TagsFilterMenu,
  useContactsList,
  useTags,
  type CampaignOption,
  type Contact,
  type ContactFilter,
} from "@/modules/contacts";
import { useEmailCampaigns } from "@/modules/email-marketing/presentation/hooks/useEmailCampaigns";
import {
  selectedCount,
  type AudienceFilter,
  type AudienceSelection,
} from "@/modules/email-marketing/presentation/utils/newCampaign";
import { FiCheck } from "@/shared/components/icons";
import { FilterBar } from "@/shared/components/ui/FilterBar";

interface CampaignAudiencePickerProps {
  filter: AudienceFilter;
  selection: AudienceSelection;
  onChange: (next: {
    filter: AudienceFilter;
    selection: AudienceSelection;
  }) => void;
  error?: string;
}

/** A round tick: the choice of a row. */
const RoundCheck = memo(function RoundCheck({ checked }: { checked: boolean }) {
  return (
    <Flex
      as="span"
      align="center"
      justify="center"
      boxSize="5"
      flexShrink={0}
      borderRadius="full"
      borderWidth="1.5px"
      borderColor={checked ? "border.brand" : "border.default"}
      bg={checked ? "bg.brand.solid" : "bg.surface"}
      color="text.onBrand"
      aria-hidden
    >
      {checked ? (
        <Icon boxSize="3">
          <FiCheck />
        </Icon>
      ) : null}
    </Flex>
  );
});

/**
 * Step 2 of a new campaign: the contacts with an e-mail, found by name, tags
 * and the campaigns they were (or were not) in, each ticked by hand, or every
 * contact of the filter at once ("Selecionar todos").
 */
export function CampaignAudiencePicker({
  filter,
  selection,
  onChange,
  error,
}: CampaignAudiencePickerProps) {
  const { t } = useTranslation("emailMarketing");
  const { data: tags = [] } = useTags();
  const { data: campaigns } = useEmailCampaigns();
  const campaignOptions = useMemo<CampaignOption[]>(
    () =>
      (campaigns ?? [])
        .filter(canHaveRecipients)
        .map((campaign) => ({ id: campaign.id, name: campaign.name })),
    [campaigns],
  );
  const listFilter = useMemo<ContactFilter>(
    () => ({
      search: filter.search.trim(),
      tagIds: filter.tagIds,
      tagMatch: filter.tagMatch,
      email: "with",
      createdFrom: null,
      createdTo: null,
      campaigns: filter.campaigns,
    }),
    [filter],
  );
  const list = useContactsList(listFilter);
  const contacts = useMemo<Contact[]>(
    () => list.data?.pages.flatMap((page) => page.contacts) ?? [],
    [list.data],
  );
  const total = list.data?.pages[0]?.total ?? 0;
  const picked = useMemo(
    () => new Set(selection.mode === "ids" ? selection.ids : []),
    [selection],
  );
  const isAll = selection.mode === "filter";
  const allLoadedPicked =
    total > 0 &&
    !list.hasNextPage &&
    contacts.every((contact) => picked.has(contact.id));
  const isAllChecked = isAll || allLoadedPicked;

  /** A new filter keeps the contacts ticked one by one, and drops "all of
   *  the filter", which was about the old one. */
  const changeFilter = (next: AudienceFilter) => {
    onChange({
      filter: next,
      selection:
        selection.mode === "filter" ? { mode: "ids", ids: [] } : selection,
    });
  };
  const toggleTag = (tagId: string) =>
    changeFilter({
      ...filter,
      tagIds: filter.tagIds.includes(tagId)
        ? filter.tagIds.filter((id) => id !== tagId)
        : [...filter.tagIds, tagId],
    });
  const toggleContact = (id: string) => {
    if (isAll) return;
    const ids = picked.has(id)
      ? [...picked].filter((item) => item !== id)
      : [...picked, id];
    onChange({ filter, selection: { mode: "ids", ids } });
  };

  /** Every contact of the filter, however many: the API resolves the
   *  filter when the campaign is created. */
  const selectAll = () => {
    if (isAllChecked) {
      const shown = new Set(contacts.map((contact) => contact.id));
      onChange({
        filter,
        selection: {
          mode: "ids",
          ids: isAll ? [] : [...picked].filter((id) => !shown.has(id)),
        },
      });
      return;
    }
    onChange({ filter, selection: { mode: "filter", total } });
  };

  const count = selectedCount(selection);

  return (
    // The list fills what the modal leaves under the filters and scrolls
    // inside; the filters, the header and the notes stay in view.
    <Flex
      direction="column"
      gap="3"
      flex="1"
      minH="0"
      data-cy="email-audience-picker"
    >
      <Flex gap="2" wrap="wrap" align="center">
        <Box flex="1" minW="220px">
          <FilterBar
            searchValue={filter.search}
            onSearchChange={(search) => changeFilter({ ...filter, search })}
            searchPlaceholder={t("newCampaign.contactsSearch")}
          />
        </Box>
        <TagsFilterMenu
          tags={tags}
          tagIds={filter.tagIds}
          tagMatch={filter.tagMatch}
          onToggle={toggleTag}
          onMatchChange={(tagMatch) => changeFilter({ ...filter, tagMatch })}
          onClear={() => changeFilter({ ...filter, tagIds: [] })}
          portalled={false}
        />
        <CampaignsFilterMenu
          campaigns={campaignOptions}
          value={filter.campaigns}
          onChange={(value) => changeFilter({ ...filter, campaigns: value })}
          dataCy="email-audience-campaigns-filter"
          portalled={false}
        />
      </Flex>

      <Box
        display="flex"
        flexDirection="column"
        flex="1"
        minH="160px"
        borderWidth="1px"
        borderColor="border.subtle"
        borderRadius="lg"
        overflow="hidden"
      >
        <Flex
          align="center"
          justify="space-between"
          gap="3"
          px="4"
          py="2.5"
          bg="bg.sunken"
          borderBottomWidth="1px"
          borderColor="border.subtle"
        >
          <chakra.button
            type="button"
            display="flex"
            alignItems="center"
            gap="3"
            fontSize="sm"
            fontWeight="500"
            role="checkbox"
            aria-checked={isAllChecked}
            disabled={total === 0}
            _disabled={{ opacity: 0.5, cursor: "not-allowed" }}
            onClick={selectAll}
            data-cy="email-audience-select-all"
          >
            <RoundCheck checked={isAllChecked} />
            {t("newCampaign.selectAll", { count: total })}
          </chakra.button>
          <Text
            fontSize="sm"
            color="text.secondary"
            data-cy="email-audience-count"
          >
            {t("newCampaign.selected", { count })}
          </Text>
        </Flex>

        <Box
          flex="1"
          minH="0"
          overflowY="auto"
          data-cy="email-audience-contacts"
        >
          {contacts.length === 0 && !list.isPending ? (
            <Text px="4" py="6" fontSize="sm" color="text.muted">
              {t("newCampaign.noContacts")}
            </Text>
          ) : null}
          {contacts.map((contact) => {
            const isChecked = isAll || picked.has(contact.id);
            return (
              <chakra.button
                key={contact.id}
                type="button"
                role="checkbox"
                aria-checked={isChecked}
                aria-label={contact.name}
                disabled={isAll}
                display="flex"
                alignItems="center"
                gap="3"
                w="full"
                px="4"
                py="2.5"
                textAlign="left"
                borderBottomWidth="1px"
                borderColor="border.subtle"
                _hover={{ bg: "bg.hover" }}
                _disabled={{ cursor: "default", _hover: { bg: "transparent" } }}
                onClick={() => toggleContact(contact.id)}
                data-cy="email-audience-row"
              >
                <RoundCheck checked={isChecked} />
                <Flex direction="column" minW={0} flex="1">
                  <Text fontSize="sm" fontWeight="500" truncate>
                    {contact.name}
                  </Text>
                  <Text fontSize="xs" color="text.muted" truncate>
                    {contact.email}
                  </Text>
                </Flex>
                <Flex
                  gap="1"
                  flexShrink={1}
                  minW={0}
                  justify="flex-end"
                  wrap="wrap"
                  maxW="45%"
                >
                  {contact.tags.slice(0, 3).map((tag) => (
                    <TagChip key={tag.id} label={tag.label} color={tag.color} />
                  ))}
                </Flex>
              </chakra.button>
            );
          })}
          {list.hasNextPage ? (
            <LoadMoreFooter
              failed={list.isFetchNextPageError}
              retryAt={retryDeadline(list)}
              isLoading={list.isFetching || list.isPlaceholderData}
              onLoadMore={() => void list.fetchNextPage()}
            />
          ) : null}
        </Box>
      </Box>

      {isAll ? (
        <Text fontSize="xs" color="text.muted">
          {t("newCampaign.allOfFilter", { count: total })}
        </Text>
      ) : (
        <Text fontSize="xs" color="text.muted">
          {t("newCampaign.onlyWithEmail")}
        </Text>
      )}
      {error ? (
        <Text fontSize="sm" color="status.error.fg" role="alert">
          {error}
        </Text>
      ) : null}
    </Flex>
  );
}
