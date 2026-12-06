import { useMemo, useState } from "react";
import { Box, chakra, Flex, Spinner, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MAX_CONTACTS_PER_BATCH } from "@pingo/shared-types";
import { Checkbox } from "@/components/ui/checkbox";
import {
  type ContactFilter,
  LoadMoreFooter,
  NO_CAMPAIGN_FILTER,
  TagChip,
  TagDot,
  TagsFilterMenu,
  type TagWithCount,
  useContactsList,
} from "@/modules/contacts";
import type { PipelineDetail } from "@/modules/pipeline/domain/entities/Pipeline";
import {
  useImportDeals,
  usePipelineContacts,
} from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import { FiCheck, FiUsers } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { CONTACT_PAGE_SIZE } from "@/modules/pipeline/presentation/utils/contactPicker";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { Tag } from "@/shared/components/ui/Tag";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { useNotify } from "@/shared/hooks/useNotify";
import { ContactLine } from "./ContactLine";

/** The tags a row shows; the rest is a "+N". */
const ROW_TAGS = 2;

interface ImportContactsModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The origin they go in. Mount one modal per opening. */
  detail: PipelineDetail;
  tags: TagWithCount[];
}

/**
 * Contacts of the base into the origin, each a new open deal at the top of the
 * stage picked: the ones checked, or every contact the search and tags match
 * (up to `MAX_CONTACTS_PER_BATCH`, the oldest first, picked on the server).
 */
export function ImportContactsModal({ isOpen, onClose, detail, tags }: ImportContactsModalProps) {
  const { t } = useTranslation("pipeline");
  const { showSuccess, showInfo, showError } = useNotify();
  const openStages = useMemo(
    () => detail.stages.filter((stage) => stage.kind !== "EXIT"),
    [detail.stages],
  );
  const [stageId, setStageId] = useState(openStages[0]?.id ?? "");
  const [search, setSearch] = useState("");
  const debounced = useDebounce(search, 300).trim();
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  /** Every contact the filter matches, not the ones checked. */
  const [everyone, setEveryone] = useState(false);

  const filter = useMemo<ContactFilter>(
    () => ({
      search: debounced,
      tagIds,
      tagMatch: "any",
      email: "any",
      createdFrom: null,
      createdTo: null,
      campaigns: NO_CAMPAIGN_FILTER,
    }),
    [debounced, tagIds],
  );
  const contacts = useContactsList(filter, isOpen, CONTACT_PAGE_SIZE);
  const rows = useMemo(
    () => contacts.data?.pages.flatMap((page) => page.contacts) ?? [],
    [contacts.data],
  );
  const total = contacts.data?.pages[0]?.total ?? 0;
  const pageIds = useMemo(
    () => contacts.data?.pages.map((page) => page.contacts.map((row) => row.id)) ?? [],
    [contacts.data],
  );
  const inOrigin = usePipelineContacts(detail.pipeline.id, pageIds);
  const importDeals = useImportDeals(detail.pipeline.id);

  const count = everyone ? Math.min(total, MAX_CONTACTS_PER_BATCH) : picked.size;
  const isFull = !everyone && picked.size >= MAX_CONTACTS_PER_BATCH;
  // "Everyone" is the search as the list shows it: never one still typed.
  const isSettling = everyone && search.trim() !== debounced;

  const toggle = (id: string) => {
    const current = new Set(picked);
    if (current.has(id)) current.delete(id);
    else if (current.size < MAX_CONTACTS_PER_BATCH) current.add(id);
    setPicked(current);
  };
  const toggleTag = (tagId: string) =>
    setTagIds((current) =>
      current.includes(tagId) ? current.filter((id) => id !== tagId) : [...current, tagId],
    );

  const submit = () => {
    if (count === 0) return;
    importDeals.mutate(
      everyone
        ? {
            stageId,
            filter: {
              ...(debounced ? { search: debounced } : {}),
              ...(tagIds.length > 0 ? { tagIds } : {}),
            },
          }
        : { stageId, contactIds: [...picked] },
      {
        onSuccess: ({ created }) => {
          onClose();
          if (created === 0) showInfo(t("deals.import.none"));
          else showSuccess(t("deals.import.done", { count: created }));
        },
        onError: (error) => showError(error),
      },
    );
  };

  return (
    <AppModal
      isOpen={isOpen}
      onClose={onClose}
      title={t("deals.import.title", { origin: detail.pipeline.name })}
      description={t("deals.import.description", {
        group: detail.group.name,
        origin: detail.pipeline.name,
      })}
      size="xl"
      height="min(760px, 88dvh)"
      isBodyFlush
      isBodyFill
      primaryActionLabel={t("deals.import.submit", { count })}
      primaryActionIcon={<FiUsers aria-hidden />}
      onPrimaryAction={submit}
      isPrimaryLoading={importDeals.isPending}
      isPrimaryDisabled={count === 0 || isSettling}
      footerLeft={
        <Text
          fontSize="sm"
          fontWeight={count === 0 ? "medium" : "semibold"}
          color={count === 0 ? "text.secondary" : "text.primary"}
          data-cy="pipeline-import-count"
        >
          {t("deals.import.selected", { count })}
        </Text>
      }
    >
      <Stack gap="3" px="6" pt="1" pb="3" borderBottomWidth="1px" borderColor="border.subtle">
        <Flex
          align="center"
          gap="3"
          p="1.5"
          ps="3.5"
          borderRadius="xl"
          bg="bg.subtle"
          borderWidth="1px"
          borderColor="border.subtle"
          minW={0}
        >
          <Text
            fontSize="sm"
            fontWeight="semibold"
            color="text.primary"
            flexShrink={0}
            id="pipeline-import-stage"
          >
            {t("deals.import.stage")}
          </Text>
          <Flex
            gap="1.5"
            overflowX="auto"
            minW={0}
            py="0.5"
            role="group"
            aria-labelledby="pipeline-import-stage"
            css={{ scrollbarWidth: "none" }}
          >
            {openStages.map((stage) => {
              const isOn = stage.id === stageId;
              return (
                <chakra.button
                  key={stage.id}
                  type="button"
                  aria-pressed={isOn}
                  display="flex"
                  alignItems="center"
                  gap="2"
                  h="9"
                  px="3"
                  flexShrink={0}
                  borderRadius="lg"
                  borderWidth="1px"
                  borderColor={isOn ? "text.primary" : "border.subtle"}
                  bg={isOn ? "text.primary" : "bg.surface"}
                  fontSize="sm"
                  fontWeight="medium"
                  color={isOn ? "bg.surface" : "text.primary"}
                  whiteSpace="nowrap"
                  boxShadow={isOn ? "0 0 0 2px {colors.bg.surface}, 0 0 0 3.5px {colors.text.primary}" : undefined}
                  transition="background-color 0.15s, border-color 0.15s, color 0.15s"
                  _hover={{ borderColor: isOn ? "text.primary" : "border.strong" }}
                  _focusVisible={{ outline: "2px solid", outlineColor: "border.focus" }}
                  onClick={() => setStageId(stage.id)}
                >
                  <TagDot color={stage.color} />
                  {stage.name}
                  {stage.kind === "ENTRY" ? (
                    <Text
                      as="span"
                      px="1.5"
                      borderRadius="md"
                      bg={isOn ? "color-mix(in srgb, {colors.bg.surface} 22%, transparent)" : "bg.emphasized"}
                      fontSize="2xs"
                      fontWeight="medium"
                      color={isOn ? "bg.surface" : "text.muted"}
                    >
                      {t("deals.import.entryBadge")}
                    </Text>
                  ) : null}
                  {isOn ? <FiCheck aria-hidden size={14} /> : null}
                </chakra.button>
              );
            })}
          </Flex>
        </Flex>
        <Flex gap="2" align="center">
          <Box flex="1" minW={0}>
            <FilterBar
              size="md"
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder={t("deals.import.search")}
            />
          </Box>
          <TagsFilterMenu
            tags={tags}
            tagIds={tagIds}
            onToggle={toggleTag}
            onClear={() => setTagIds([])}
            portalled={false}
          />
        </Flex>
      </Stack>
      <Flex align="center" justify="space-between" gap="2" px="6" pt="3" pb="1.5">
        <Checkbox
          size="sm"
          colorPalette="brand"
          checked={everyone}
          disabled={total === 0}
          onCheckedChange={() => {
            setEveryone((value) => !value);
            setPicked(new Set());
          }}
          data-cy="pipeline-import-all"
        >
          {t("deals.import.selectAll", { count: total })}
        </Checkbox>
        {(everyone && total > MAX_CONTACTS_PER_BATCH) || isFull ? (
          <Text fontSize="xs" color="text.muted">
            {t("deals.import.limit", { max: MAX_CONTACTS_PER_BATCH })}
          </Text>
        ) : null}
      </Flex>
      <Stack
        as="ul"
        flex="1"
        minH={0}
        overflowY="auto"
        gap="0"
        px="3"
        pb="2"
        listStyleType="none"
        aria-label={t("deals.import.list")}
        data-cy="pipeline-import-list"
      >
        {contacts.isPending ? (
          <Flex justify="center" align="center" flex="1">
            <Spinner size="sm" color="text.muted" />
          </Flex>
        ) : rows.length === 0 ? (
          <Flex justify="center" align="center" flex="1">
            <Text fontSize="sm" color="text.muted">
              {t("deals.create.noContacts")}
            </Text>
          </Flex>
        ) : (
          rows.map((row) => {
            const checked = everyone || picked.has(row.id);
            // With "everyone", the filter picks: rows are not unchecked one by one.
            const isDisabled = everyone || (!checked && isFull);
            const isIn = inOrigin.has(row.id);
            return (
              <Box as="li" key={row.id}>
                <chakra.button
                  type="button"
                  role="checkbox"
                  aria-checked={checked}
                  aria-label={row.name}
                  disabled={isDisabled}
                  display="flex"
                  alignItems="center"
                  gap="3"
                  w="full"
                  px="3"
                  py="2.5"
                  borderRadius="lg"
                  textAlign="start"
                  bg={checked ? "bg.subtle" : undefined}
                  transition="background-color 0.15s"
                  _hover={{ bg: "bg.subtle" }}
                  _disabled={{ cursor: "default" }}
                  _focusVisible={{ outline: "2px solid", outlineColor: "border.focus", outlineOffset: "-2px" }}
                  onClick={() => toggle(row.id)}
                >
                  <ContactLine contact={row} />
                  <Flex gap="1" flexShrink={0} align="center">
                    {isIn ? <Tag>{t("deals.import.already")}</Tag> : null}
                    {row.tags.slice(0, ROW_TAGS).map((tag) => (
                      <TagChip key={tag.id} label={tag.label} color={tag.color} />
                    ))}
                    {row.tags.length > ROW_TAGS ? (
                      <Text fontSize="xs" color="text.muted">
                        +{row.tags.length - ROW_TAGS}
                      </Text>
                    ) : null}
                  </Flex>
                  <RoundCheck checked={checked} />
                </chakra.button>
              </Box>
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
    </AppModal>
  );
}

/** The round check at the end of a row. */
function RoundCheck({ checked }: { checked: boolean }) {
  return (
    <Flex
      aria-hidden
      align="center"
      justify="center"
      flexShrink={0}
      boxSize="6"
      ms="1"
      borderRadius="full"
      borderWidth="1.5px"
      borderColor={checked ? "text.primary" : "border.strong"}
      bg={checked ? "text.primary" : "bg.surface"}
      color="bg.surface"
      transition="background-color 0.15s, border-color 0.15s"
    >
      {checked ? <FiCheck size={13} strokeWidth={3} /> : null}
    </Flex>
  );
}
