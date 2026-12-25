import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useAgentsList } from "@/modules/ai-actions";
import { useUserAvatarRef } from "@/modules/auth";
import { useTags } from "@/modules/contacts";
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
} from "@/modules/pipeline/application/query/usePipelineDeals";
import type { DropPlace } from "@/modules/pipeline/application/query/dealMove";
import { isBoardFiltered } from "@/modules/pipeline/presentation/utils/boardFilters";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { useNotify } from "@/shared/hooks/useNotify";
import { BoardToolbar } from "./BoardToolbar";
import { CloseDealModal } from "./CloseDealModal";
import { DealBulkActions } from "./DealBulkActions";
import { DealModal } from "./DealModal";
import { PipelineBoard } from "./PipelineBoard";

interface DealsBoardProps {
  /** The origin shown. Mount one board per origin (`key`). */
  detail: PipelineDetail;
  /** A new deal, in a stage: the "+" of a column. The page owns the form. */
  onCreate: (stageId: string) => void;
  /** The gear of the toolbar: the page owns the stages editor and the
   *  webhooks. */
  onEditStages: () => void;
  onOpenWebhooks: () => void;
  /** Only for an ADMIN. */
  onEditStalled?: () => void;
}

/** `dropped`: the card was dropped on Concluído, won or lost is chosen. */
/** The search param of a deal to open (`ContactDealsTab` writes it). */
const DEAL_PARAM = "deal";

type Closing = { deal: DealCard; status: "WON" | "LOST"; dropped?: boolean };

/** The deals of an origin: the filters, the columns, the deal beside them
 *  and every action on a deal but creating and importing (the header's). */
export function DealsBoard({
  detail,
  onCreate,
  onEditStages,
  onOpenWebhooks,
  onEditStalled,
}: DealsBoardProps) {
  const { t } = useTranslation("pipeline");
  const { showSuccess } = useNotify();
  const pipelineId = detail.pipeline.id;
  const tagsQuery = useTags();
  const knownTagIds = useMemo(
    () =>
      tagsQuery.data ? new Set(tagsQuery.data.map((tag) => tag.id)) : null,
    [tagsQuery.data],
  );
  // A deal goes to an active agent only: the filter and the modal offer those.
  const agentsQuery = useAgentsList();
  const userAvatarRef = useUserAvatarRef();
  const agents = useMemo(
    () => (agentsQuery.data ?? []).filter((agent) => agent.active),
    [agentsQuery.data],
  );
  const knownAgentIds = useMemo(
    () => (agentsQuery.data ? new Set(agents.map((agent) => agent.id)) : null),
    [agentsQuery.data, agents],
  );
  const filters = useBoardFilters(knownTagIds, knownAgentIds);
  const boardQuery = usePipelineBoard(pipelineId, filters.filter);
  usePipelineLive(pipelineId);
  const updateStatus = useUpdateDealStatus(pipelineId);
  const deleteDeal = useDeleteDeal(pipelineId);
  const moveDeal = useMoveDeal(pipelineId, filters.filter, filters.sort);
  // Days in a stage are counted from when the board opened.
  const [now] = useState(() => Date.now());
  // `?deal=<id>` (a contact's deal, from its modal) opens that deal; the
  // param leaves the URL once read, so closing the modal is not undone.
  const [params, setParams] = useSearchParams();
  const linkedDealId = params.get(DEAL_PARAM);
  const [openDealId, setOpenDealId] = useState<string | null>(linkedDealId);
  useEffect(() => {
    if (!linkedDealId) return;
    setOpenDealId(linkedDealId);
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        next.delete(DEAL_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [linkedDealId, setParams]);
  const [closing, setClosing] = useState<Closing | null>(null);
  const [removing, setRemoving] = useState<DealCard | null>(null);

  const scope = JSON.stringify([
    pipelineId,
    detail.stages.map((stage) => stage.id),
    filters.filter,
    filters.sort,
  ]);
  const [selectionScope, setSelectionScope] = useState(scope);
  const [selected, setSelected] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  if (selectionScope !== scope) {
    setSelectionScope(scope);
    setSelected(new Set());
  }
  const toggleSelection = useCallback(
    (ids: string[]) =>
      setSelected((current) => {
        const next = new Set(current);
        const remove = ids.every((id) => next.has(id));
        for (const id of ids) {
          if (remove) next.delete(id);
          else next.add(id);
        }
        return next;
      }),
    [],
  );
  const finishSelection = useCallback(
    (ids: string[]) =>
      setSelected((current) => {
        const done = new Set(ids);
        return new Set([...current].filter((id) => !done.has(id)));
      }),
    [],
  );
  const tags = tagsQuery.data ?? [];
  const isFiltered = isBoardFiltered(filters.filter);

  const addToStage = useCallback(
    (stage: PipelineStage) => onCreate(stage.id),
    [onCreate],
  );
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
                stage:
                  detail.stages.find((stage) => stage.id === stageId)?.name ??
                  "",
              }),
            ),
        },
      ),
    [move, showSuccess, t, detail.stages],
  );

  const confirmClose = (lostReasonId: string | undefined) => {
    if (!closing) return;
    const { deal, status } = closing;
    updateStatus.mutate(
      {
        id: deal.id,
        input:
          status === "LOST" && lostReasonId
            ? { status, lostReasonId }
            : { status },
      },
      {
        onSuccess: () => {
          showSuccess(
            t(status === "WON" ? "deals.close.won" : "deals.close.lost"),
          );
          setClosing(null);
          // Closed from its modal: the modal goes with it.
          setOpenDealId((open) => (open === deal.id ? null : open));
        },
      },
    );
  };

  const confirmRemove = () => {
    if (!removing) return;
    const id = removing.id;
    deleteDeal.mutate(id, {
      onSuccess: () => {
        finishSelection([id]);
        showSuccess(t("deals.remove.done"));
        if (openDealId === id) setOpenDealId(null);
      },
      onSettled: () => setRemoving(null),
    });
  };

  return (
    <Stack gap="4">
      <BoardToolbar
        search={filters.search}
        onSearchChange={filters.setSearch}
        tags={tags}
        tagIds={filters.tagIds}
        onToggleTag={filters.toggleTag}
        onClearTags={filters.clearTags}
        status={filters.status}
        onStatusChange={filters.setStatus}
        agents={agents}
        userAvatarRef={userAvatarRef}
        assignee={filters.assignee}
        onAssigneeChange={filters.setAssignee}
        sort={filters.sort}
        onSortChange={filters.setSort}
        counts={boardQuery.data}
        onEditStages={onEditStages}
        onOpenWebhooks={onOpenWebhooks}
        onEditStalled={onEditStalled}
      />
      {selected.size ? (
        <DealBulkActions
          key={scope}
          ids={selected}
          tags={tags}
          detail={detail}
          onDone={finishSelection}
          onClear={() => setSelected(new Set())}
        />
      ) : null}
      <PipelineBoard
        selectedIds={selected}
        onSelect={toggleSelection}
        onCardsRemoved={finishSelection}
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
        onRemove={remove}
        onMove={moveTo}
        onDropOnExit={dropOnExit}
      />
      <DealModal
        dealId={openDealId}
        pipelineId={pipelineId}
        stages={detail.stages}
        tags={tags}
        areTagsLoaded={tagsQuery.isSuccess}
        agents={agents}
        now={now}
        onClose={() => setOpenDealId(null)}
        onCloseDeal={closeDeal}
        onReopen={reopen}
        onRemove={remove}
        onMoveStage={moveToStage}
      />
      {closing ? (
        <CloseDealModal
          key={
            closing.dropped
              ? closing.deal.id
              : `${closing.deal.id}-${closing.status}`
          }
          isOpen
          onClose={() => setClosing(null)}
          status={closing.status}
          name={closing.deal.contact.name}
          isSaving={updateStatus.isPending}
          onConfirm={confirmClose}
          onStatusChange={
            closing.dropped
              ? (status) =>
                  setClosing((current) => current && { ...current, status })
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
    </Stack>
  );
}
