import { useMemo, useState } from "react";
import { Box, Button, Flex, Spinner, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { MAX_CONTACTS_PER_BATCH } from "@pingo/shared-types";
import { Checkbox } from "@/components/ui/checkbox";
import {
  type ContactFilter,
  LoadMoreFooter,
  NO_CAMPAIGN_FILTER,
  TagChip,
  TagsFilterMenu,
  type TagWithCount,
  useContactsList,
} from "@/modules/contacts";
import type { PipelineDetail } from "@/modules/pipeline/domain/entities/Pipeline";
import {
  useImportDeals,
  usePipelineContacts,
} from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import { FiUsers } from "@/shared/components/icons";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ChatAvatar } from "@/shared/components/ui/ChatAvatar";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { Tag } from "@/shared/components/ui/Tag";
import { useDebounce } from "@/shared/hooks/useDebounce";
import { useNotify } from "@/shared/hooks/useNotify";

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
  const contacts = useContactsList(filter, isOpen);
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
      title={t("deals.import.title")}
      description={t("deals.import.description", { origin: detail.pipeline.name })}
      size="lg"
      scrollBehavior="inside"
      primaryActionLabel={t("deals.import.submit", { count })}
      primaryActionIcon={<FiUsers aria-hidden />}
      onPrimaryAction={submit}
      isPrimaryLoading={importDeals.isPending}
      isPrimaryDisabled={count === 0 || isSettling}
      footerLeft={
        <Text fontSize="sm" color="text.muted" data-cy="pipeline-import-count">
          {t("deals.import.selected", { count })}
        </Text>
      }
    >
      <Stack gap="4">
        <Stack gap="1.5">
          <Text fontSize="sm" fontWeight="medium" id="pipeline-import-stage">
            {t("deals.import.stage")}
          </Text>
          <Flex gap="1.5" wrap="wrap" role="group" aria-labelledby="pipeline-import-stage">
            {openStages.map((stage) => (
              <Button
                key={stage.id}
                size="xs"
                variant={stage.id === stageId ? "solid" : "outline"}
                aria-pressed={stage.id === stageId}
                onClick={() => setStageId(stage.id)}
              >
                {stage.name}
                {stage.kind === "ENTRY" ? (
                  <Text as="span" fontWeight="normal" opacity={0.8}>
                    · {t("deals.entry")}
                  </Text>
                ) : null}
              </Button>
            ))}
          </Flex>
        </Stack>
        <Flex gap="2" align="center" wrap="wrap">
          <Box flex="1 1 220px">
            <FilterBar
              size="sm"
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder={t("deals.create.contactSearch")}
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
        <Flex align="center" justify="space-between" gap="2" wrap="wrap">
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
          gap="0.5"
          listStyleType="none"
          aria-label={t("deals.import.list")}
          data-cy="pipeline-import-list"
        >
          {contacts.isPending ? (
            <Flex justify="center" py="4">
              <Spinner size="sm" />
            </Flex>
          ) : rows.length === 0 ? (
            <Text fontSize="sm" color="text.muted" py="3" px="1">
              {t("deals.create.noContacts")}
            </Text>
          ) : (
            rows.map((row) => {
              const checked = everyone || picked.has(row.id);
              return (
                <Box as="li" key={row.id}>
                  <Checkbox
                    size="sm"
                    colorPalette="brand"
                    checked={checked}
                    // With "everyone", the filter picks: rows are not unchecked one by one.
                    disabled={everyone || (!checked && isFull)}
                    onCheckedChange={() => toggle(row.id)}
                    w="full"
                    p="1.5"
                    borderRadius="8px"
                    _hover={{ bg: "bg.hover" }}
                  >
                    <Flex align="center" gap="2" minW={0} flex="1">
                      <ChatAvatar name={row.name} size="sm" />
                      <Box flex="1" minW={0}>
                        <Text fontSize="sm" truncate>
                          {row.name}
                        </Text>
                        <Text fontSize="xs" color="text.muted" truncate>
                          {row.email ?? row.phone?.e164 ?? ""}
                        </Text>
                      </Box>
                      {inOrigin.has(row.id) ? <Tag>{t("deals.import.already")}</Tag> : null}
                      {row.tags.slice(0, ROW_TAGS).map((tag) => (
                        <TagChip key={tag.id} label={tag.label} color={tag.color} />
                      ))}
                      {row.tags.length > ROW_TAGS ? (
                        <Text fontSize="xs" color="text.muted">
                          +{row.tags.length - ROW_TAGS}
                        </Text>
                      ) : null}
                    </Flex>
                  </Checkbox>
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
      </Stack>
    </AppModal>
  );
}
