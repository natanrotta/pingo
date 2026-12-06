import { useCallback, useMemo, useState } from "react";
import { Stack } from "@chakra-ui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { queryKeys } from "@/core/query/queryKeys";
import { ContactModal, useContact, useTags } from "@/modules/contacts";
import type {
  DealCard,
  PipelineDetail,
  PipelineStage,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { useBoardFilters } from "@/modules/pipeline/presentation/hooks/useBoardFilters";
import {
  useDeleteDeal,
  useMoveDeal,
  usePipelineBoard,
  usePipelineLive,
  useUpdateDealStatus,
} from "@/modules/pipeline/presentation/hooks/usePipelineDeals";
import type { DropPlace } from "@/modules/pipeline/presentation/utils/dealMove";
import { isBoardFiltered } from "@/modules/pipeline/presentation/utils/boardFilters";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useNotify } from "@/shared/hooks/useNotify";
import { BoardToolbar } from "./BoardToolbar";
import { CloseDealModal } from "./CloseDealModal";
import { DealCreateModal } from "./DealCreateModal";
import { DealDrawer } from "./DealDrawer";
import { ImportContactsModal } from "./ImportContactsModal";
import { PipelineBoard } from "./PipelineBoard";

interface DealsBoardProps {
  /** The origin shown. Mount one board per origin (`key`). */
  detail: PipelineDetail;
}

type Creating = { opening: number; stageId?: string };
/** `dropped`: the card was dropped on Concluído, won or lost is chosen. */
type Closing = { deal: DealCard; status: "WON" | "LOST"; dropped?: boolean };

/** The deals of an origin: the filters, the columns, the deal beside them
 *  and every action on a deal. */
export function DealsBoard({ detail }: DealsBoardProps) {
  const { t } = useTranslation("pipeline");
  const { showSuccess } = useNotify();
  const queryClient = useQueryClient();
  const pipelineId = detail.pipeline.id;
  const tagsQuery = useTags();
  const knownTagIds = useMemo(
    () => (tagsQuery.data ? new Set(tagsQuery.data.map((tag) => tag.id)) : null),
    [tagsQuery.data],
  );
  const filters = useBoardFilters(knownTagIds);
  const boardQuery = usePipelineBoard(pipelineId, filters.filter);
  usePipelineLive(pipelineId);
  const updateStatus = useUpdateDealStatus(pipelineId);
  const deleteDeal = useDeleteDeal(pipelineId);
  const moveDeal = useMoveDeal(pipelineId, filters.filter, filters.sort);
  // Days in a stage are counted from when the board opened.
  const [now] = useState(() => Date.now());
  const [creating, setCreating] = useState<Creating | null>(null);
  const [importing, setImporting] = useState(false);
  const [openDealId, setOpenDealId] = useState<string | null>(null);
  const [closing, setClosing] = useState<Closing | null>(null);
  const [removing, setRemoving] = useState<DealCard | null>(null);
  const [contactId, setContactId] = useState<string | null>(null);
  const contactQuery = useContact(contactId);

  const tags = tagsQuery.data ?? [];
  const isFiltered = isBoardFiltered(filters.filter);

  const create = useCallback(
    (stageId?: string) =>
      setCreating((previous) => ({ opening: (previous?.opening ?? 0) + 1, stageId })),
    [],
  );
  const addToStage = useCallback((stage: PipelineStage) => create(stage.id), [create]);
  const openDeal = useCallback((deal: DealCard) => setOpenDealId(deal.id), []);
  const closeDeal = useCallback(
    (deal: DealCard, status: "WON" | "LOST") => setClosing({ deal, status }),
    [],
  );
  const reopen = useCallback(
    (deal: DealCard) =>
      updateStatus.mutate(
        { id: deal.id, input: { status: "OPEN" } },
        { onSuccess: () => showSuccess(t("deals.close.reopened")) },
      ),
    [updateStatus, showSuccess, t],
  );
  const remove = useCallback((deal: DealCard) => setRemoving(deal), []);
  const { mutate: move } = moveDeal;
  const moveTo = useCallback(
    (deal: DealCard, toStageId: string, place: DropPlace) =>
      move({ deal, toStageId, place }),
    [move],
  );
  const dropOnExit = useCallback(
    (deal: DealCard) => setClosing({ deal, status: "WON", dropped: true }),
    [],
  );
  const moveToStage = useCallback(
    (deal: DealCard, stageId: string) =>
      move(
        { deal, toStageId: stageId, place: { index: 0 } },
        {
          onSuccess: () =>
            showSuccess(
              t("deals.drag.moved", {
                stage: detail.stages.find((stage) => stage.id === stageId)?.name ?? "",
              }),
            ),
        },
      ),
    [move, showSuccess, t, detail.stages],
  );

  const confirmClose = (lostReason: string) => {
    if (!closing) return;
    const { deal, status } = closing;
    updateStatus.mutate(
      {
        id: deal.id,
        input: status === "LOST" && lostReason ? { status, lostReason } : { status },
      },
      {
        onSuccess: () => {
          showSuccess(t(status === "WON" ? "deals.close.won" : "deals.close.lost"));
          setClosing(null);
        },
      },
    );
  };

  const confirmRemove = () => {
    if (!removing) return;
    const id = removing.id;
    deleteDeal.mutate(id, {
      onSuccess: () => {
        showSuccess(t("deals.remove.done"));
        if (openDealId === id) setOpenDealId(null);
      },
      onSettled: () => setRemoving(null),
    });
  };

  const closeContact = () => {
    setContactId(null);
    // A name, an e-mail or a tag changed there shows on the cards.
    void queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.deals(pipelineId) });
  };

  return (
    <Stack gap="3">
      <BoardToolbar
        search={filters.search}
        onSearchChange={filters.setSearch}
        tags={tags}
        tagIds={filters.tagIds}
        onToggleTag={filters.toggleTag}
        onClearTags={filters.clearTags}
        status={filters.status}
        onStatusChange={filters.setStatus}
        sort={filters.sort}
        onSortChange={filters.setSort}
        counts={boardQuery.data}
        onAdd={() => create()}
        onImport={() => setImporting(true)}
      />
      <PipelineBoard
        pipelineId={pipelineId}
        stages={detail.stages}
        counts={boardQuery.data}
        filter={filters.filter}
        sort={filters.sort}
        isFiltered={isFiltered}
        now={now}
        onAdd={addToStage}
        onOpen={openDeal}
        onClose={closeDeal}
        onReopen={reopen}
        onRemove={remove}
        onMove={moveTo}
        onDropOnExit={dropOnExit}
      />
      {creating ? (
        <DealCreateModal
          key={creating.opening}
          isOpen
          onClose={() => setCreating(null)}
          detail={detail}
          initialStageId={creating.stageId}
          tags={tags}
        />
      ) : null}
      {importing ? (
        <ImportContactsModal
          isOpen
          onClose={() => setImporting(false)}
          detail={detail}
          tags={tags}
        />
      ) : null}
      <DealDrawer
        dealId={openDealId}
        pipelineId={pipelineId}
        stages={detail.stages}
        tags={tags}
        now={now}
        onClose={() => setOpenDealId(null)}
        onCloseDeal={closeDeal}
        onReopen={reopen}
        onRemove={remove}
        onViewContact={setContactId}
        onMoveStage={moveToStage}
      />
      {closing ? (
        <CloseDealModal
          key={closing.dropped ? closing.deal.id : `${closing.deal.id}-${closing.status}`}
          isOpen
          onClose={() => setClosing(null)}
          status={closing.status}
          name={closing.deal.contact.name}
          isSaving={updateStatus.isPending}
          onConfirm={confirmClose}
          onStatusChange={
            closing.dropped
              ? (status) => setClosing((current) => current && { ...current, status })
              : undefined
          }
        />
      ) : null}
      <ConfirmDialog
        isOpen={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={confirmRemove}
        isLoading={deleteDeal.isPending}
        isDanger
        title={t("deals.remove.title", { name: removing?.contact.name ?? "" })}
        description={t("deals.remove.description")}
        confirmLabel={t("deals.remove.confirm")}
      />
      {contactId && contactQuery.data ? (
        <ContactModal
          key={contactId}
          isOpen
          onClose={closeContact}
          contact={contactQuery.data}
          tags={tags}
          areTagsLoaded={tagsQuery.isSuccess}
        />
      ) : null}
    </Stack>
  );
}
