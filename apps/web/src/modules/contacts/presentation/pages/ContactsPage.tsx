import { retryDeadline } from "@/core/errors/AppError";
import { useFeature, useTagOptions } from "@/core/access/FeatureContext";
import { useCallback, useMemo, useState } from "react";
import { Box, Button, Flex, Icon, useDisclosure } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type {
  Contact,
  ContactEmailFilter,
} from "@/modules/contacts/domain/entities/Contact";
import { BulkActionsBar } from "@/modules/contacts/presentation/components/BulkActionsBar";
import { ContactModal } from "@/modules/contacts/presentation/components/ContactModal";
import { ContactsTable } from "@/modules/contacts/presentation/components/ContactsTable";
import { CampaignsFilterMenu } from "@/modules/contacts/presentation/components/CampaignsFilterMenu";
import { TagsModal } from "@/modules/contacts/presentation/components/TagsModal";
import { TagsFilterMenu } from "@/modules/contacts/presentation/components/TagsFilterMenu";
import { useCampaignOptions } from "@/modules/contacts/application/query/useCampaignOptions";
import { useContactFilters } from "@/modules/contacts/presentation/hooks/useContactFilters";
import {
  useBulkContacts,
  useContactsList,
  useDeleteContact,
  type BulkContactsVariables,
} from "@/modules/contacts/application/query/useContacts";
import { useTags } from "@/modules/contacts/application/query/useTags";
import { CONTACT_EMAIL_FILTERS } from "@pingo/shared-types";
import {
  FiAtSign,
  FiPlus,
  FiSearch,
  FiTag,
  FiUploadCloud,
  FiUsers,
} from "@/shared/components/icons";
import { openContactImportModal } from "@/modules/contacts/presentation/hooks/useContactImportModal";
import { TableSkeleton } from "@/shared/components/skeletons/TableSkeleton";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { CountBadge } from "@/shared/components/ui/CountBadge";
import { DayRangeFilterMenu } from "@/shared/components/ui/DayRangeFilterMenu";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { FilterBar } from "@/shared/components/ui/FilterBar";
import { FilterMenu } from "@/shared/components/ui/FilterMenu";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { Panel } from "@/shared/components/ui/Panel";
import { useNotify } from "@/shared/hooks/useNotify";

/** What the modal of a contact shows: a new one, or a saved one as its row
 *  is now. Every opening has its own number, so the form starts again from
 *  that data (an edit that was cancelled is gone). */
type Opened = { opening: number; contact: Contact | null };

/** What waits for the question before a delete. */
type PendingDelete =
  { kind: "one"; contact: Contact } | { kind: "selected"; count: number };

/**
 * Contatos: the people of the account, searched by name, e-mail or a phone
 * typed in any way, and filtered by tags (any or all), by e-mail and by the
 * day they were created (in the URL). More rows load as the list scrolls.
 * Rows are selected to tag, untag or delete many at once; a row opens the
 * contact in a modal, and "Tags" opens the drawer of the tags.
 */
export function ContactsPage() {
  const { t } = useTranslation("contacts");
  const { showSuccess } = useNotify();

  const canManageTags = useFeature("TAGS");
  const canTag = useTagOptions();
  const canImport = useFeature("CONTACT_IMPORTS");
  const canReadCampaigns = useFeature("EMAIL_MARKETING");
  const tagsQuery = useTags(canTag);
  const tags = useMemo(() => tagsQuery.data ?? [], [tagsQuery.data]);
  // Without the tags (they failed), a tag of the URL cannot be trusted: the
  // list goes on without it.
  const knownTagIds = useMemo(
    () =>
      tagsQuery.data
        ? new Set(tagsQuery.data.map(({ id }) => id))
        : !canTag || tagsQuery.isError
          ? new Set<string>()
          : null,
    [canTag, tagsQuery.data, tagsQuery.isError],
  );
  const campaignsQuery = useCampaignOptions(canReadCampaigns);
  const campaignOptions = useMemo(
    () => campaignsQuery.data ?? [],
    [campaignsQuery.data],
  );
  // The same for the campaigns of the URL.
  const knownCampaignIds = useMemo(
    () =>
      campaignsQuery.data
        ? new Set(campaignsQuery.data.map(({ id }) => id))
        : !canReadCampaigns || campaignsQuery.isError
          ? new Set<string>()
          : null,
    [canReadCampaigns, campaignsQuery.data, campaignsQuery.isError],
  );
  const filters = useContactFilters(knownTagIds, knownCampaignIds);
  const listQuery = useContactsList(filters.filter, filters.isReady);
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = listQuery;
  const contacts = useMemo(
    () => listQuery.data?.pages.flatMap((page) => page.contacts) ?? [],
    [listQuery.data],
  );
  const total = listQuery.data?.pages[0]?.total ?? 0;

  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  // Reconcile before committing the toolbar so bulk actions never target a previous filter.
  const filterKey = JSON.stringify(filters.filter);
  const [selectionScope, setSelectionScope] = useState({ filterKey, contacts });
  if (
    selectionScope.contacts !== contacts ||
    selectionScope.filterKey !== filterKey
  ) {
    setSelectionScope({ filterKey, contacts });
    if (selectedIds.size) {
      if (selectionScope.filterKey !== filterKey) {
        setSelectedIds(new Set());
      } else {
        const loaded = new Set(contacts.map(({ id }) => id));
        const kept = [...selectedIds].filter((id) => loaded.has(id));
        if (kept.length !== selectedIds.size) setSelectedIds(new Set(kept));
      }
    }
  }

  const contactModal = useDisclosure();
  const tagsModal = useDisclosure();
  // Kept after the modal closes: it is still on screen while it leaves.
  const [opened, setOpened] = useState<Opened>({
    opening: 0,
    contact: null,
  });
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(
    null,
  );
  const deleteContact = useDeleteContact();
  const bulk = useBulkContacts();

  const { onOpen: openContactModal } = contactModal;
  const openNew = useCallback(() => {
    setOpened((current) => ({ opening: current.opening + 1, contact: null }));
    openContactModal();
  }, [openContactModal]);
  const openContact = useCallback(
    (contact: Contact) => {
      setOpened((current) => ({ opening: current.opening + 1, contact }));
      openContactModal();
    },
    [openContactModal],
  );
  const askDelete = useCallback(
    (contact: Contact) => setPendingDelete({ kind: "one", contact }),
    [],
  );

  const toggle = useCallback(
    (id: string) =>
      setSelectedIds((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    [],
  );
  const toggleAll = useCallback(
    () =>
      setSelectedIds((current) =>
        contacts.length > 0 && contacts.every(({ id }) => current.has(id))
          ? new Set()
          : new Set(contacts.map(({ id }) => id)),
      ),
    [contacts],
  );
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const runBulk = useCallback(
    (variables: Omit<BulkContactsVariables, "contactIds">) =>
      bulk.mutate(
        { ...variables, contactIds: [...selectedIds] },
        {
          onSuccess: (affected) => {
            showSuccess(
              t(`bulk.done.${variables.action}`, { count: affected }),
            );
            if (variables.action === "delete") clearSelection();
          },
        },
      ),
    [bulk, clearSelection, selectedIds, showSuccess, t],
  );

  const confirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === "selected") {
      runBulk({ action: "delete" });
      setPendingDelete(null);
      return;
    }
    const { contact } = pendingDelete;
    deleteContact.mutate(contact.id, {
      onSuccess: () => {
        showSuccess(t("form.deleted"));
        setSelectedIds((current) => {
          const next = new Set(current);
          next.delete(contact.id);
          return next;
        });
      },
      onSettled: () => setPendingDelete(null),
    });
  };

  const emailOptions = useMemo(
    () =>
      CONTACT_EMAIL_FILTERS.map((value) => ({
        value,
        label: t(`filter.emailOption.${value}`),
      })),
    [t],
  );

  const renderBody = () => {
    if (listQuery.isError && !listQuery.data) {
      return (
        <EmptyState
          icon={FiUsers}
          title={t("error.title")}
          description={t("error.description")}
          actionLabel={t("error.retry")}
          onAction={() => void listQuery.refetch()}
          size="sm"
        />
      );
    }
    if (!listQuery.data) return <TableSkeleton rows={8} columns={6} />;
    if (contacts.length === 0 && !filters.isFiltered) {
      return (
        <EmptyState
          icon={FiUsers}
          title={t("empty.title")}
          description={t("empty.description")}
          actionLabel={t("newContact")}
          onAction={openNew}
          size="sm"
        />
      );
    }
    return (
      <Box
        display="flex"
        flexDirection="column"
        flex="1"
        minH={0}
        opacity={listQuery.isPlaceholderData ? 0.6 : 1}
        transition="opacity 150ms ease"
      >
        <ContactsTable
          contacts={contacts}
          selectedIds={selectedIds}
          onToggle={toggle}
          onToggleAll={toggleAll}
          onOpen={openContact}
          onDelete={askDelete}
          hasMore={Boolean(hasNextPage)}
          loadFailed={listQuery.isFetchNextPageError}
          retryAt={retryDeadline(listQuery)}
          isLoadingMore={listQuery.isFetching || listQuery.isPlaceholderData}
          onLoadMore={loadMore}
          empty={
            <EmptyState
              icon={FiSearch}
              title={t("noResults.title")}
              description={t("noResults.description")}
              actionLabel={t("noResults.clear")}
              onAction={filters.clear}
              size="sm"
            />
          }
        />
      </Box>
    );
  };

  return (
    <>
      <PageHeader
        icon={FiUsers}
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <Box w={{ base: "full", md: "260px" }} role="search">
              <FilterBar
                size="sm"
                searchValue={filters.search}
                onSearchChange={filters.setSearch}
                searchPlaceholder={t("searchPlaceholder")}
                searchLabel={t("searchLabel")}
              />
            </Box>
            {canManageTags && (
              <Button
                variant="outline"
                size="sm"
                onClick={tagsModal.onOpen}
                aria-expanded={tagsModal.open}
                data-cy="contacts-open-tags"
              >
                <Icon boxSize={3.5} aria-hidden>
                  <FiTag />
                </Icon>
                {t("tags.open")}
              </Button>
            )}
            {canImport && (
              <Button
                variant="outline"
                size="sm"
                onClick={openContactImportModal}
                data-cy="contacts-import"
              >
                <Icon boxSize={3.5} aria-hidden>
                  <FiUploadCloud />
                </Icon>
                {t("importButton")}
              </Button>
            )}
            <Button size="sm" onClick={openNew} data-cy="contacts-new">
              <Icon boxSize={3.5} aria-hidden>
                <FiPlus />
              </Icon>
              {t("newContact")}
            </Button>
          </>
        }
      />

      <Panel
        title={
          <Flex as="span" align="center" gap="2">
            {t(filters.isFiltered ? "list.filtered" : "list.all")}
            <CountBadge
              count={total}
              max={Number.MAX_SAFE_INTEGER}
              variant="subtle"
              ariaLabel={t("list.count", { count: total })}
            />
          </Flex>
        }
        actions={
          <>
            {canTag && (
              <TagsFilterMenu
                tags={tags}
                tagIds={filters.tagIds}
                tagMatch={filters.tagMatch}
                onToggle={filters.toggleTag}
                onMatchChange={filters.setTagMatch}
                onClear={filters.clearTags}
              />
            )}
            <FilterMenu<ContactEmailFilter>
              label={t("filter.email")}
              icon={FiAtSign}
              value={filters.email}
              allValue="any"
              options={emailOptions}
              onChange={filters.setEmail}
              dataCy="contacts-email-filter"
            />
            {canReadCampaigns && (
              <CampaignsFilterMenu
                campaigns={campaignOptions}
                value={filters.campaigns}
                onChange={filters.setCampaigns}
              />
            )}
            <DayRangeFilterMenu
              label={t("filter.created")}
              from={filters.days.from}
              to={filters.days.to}
              onChange={filters.setDays}
              onClear={filters.clearDays}
              dataCy="contacts-created-filter"
            />
          </>
        }
        // Fills what the header leaves of the page; the table scrolls inside.
        flexGrow={1}
        flexBasis="0px"
        minH="360px"
      >
        {renderBody()}
      </Panel>

      {selectedIds.size > 0 ? (
        <BulkActionsBar
          ids={selectedIds}
          kind="contact"
          canTag={canTag}
          onDone={(ids) =>
            setSelectedIds((current) => {
              const done = new Set(ids);
              return new Set([...current].filter((id) => !done.has(id)));
            })
          }
          tags={tags}
          isBusy={bulk.isPending}
          onAddTag={(tagId) => runBulk({ action: "addTag", tagId })}
          onRemoveTag={(tagId) => runBulk({ action: "removeTag", tagId })}
          onDelete={() =>
            setPendingDelete({ kind: "selected", count: selectedIds.size })
          }
          onClear={clearSelection}
        />
      ) : null}
      <ContactModal
        key={opened.opening}
        isOpen={contactModal.open}
        onClose={contactModal.onClose}
        contact={opened.contact}
        tags={tags}
        areTagsLoaded={tagsQuery.isSuccess}
      />
      <TagsModal
        isOpen={tagsModal.open}
        onClose={tagsModal.onClose}
        tags={tags}
        isLoading={tagsQuery.isLoading}
      />
      <ConfirmDialog
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
        isLoading={deleteContact.isPending}
        title={
          pendingDelete?.kind === "selected"
            ? t("bulk.deleteTitle", { count: pendingDelete.count })
            : t("delete.title", {
                name:
                  pendingDelete?.kind === "one"
                    ? pendingDelete.contact.name
                    : "",
              })
        }
        description={
          pendingDelete?.kind === "selected"
            ? t("bulk.deleteDescription")
            : t("delete.description")
        }
        confirmLabel={t("actions.delete")}
      />
    </>
  );
}
