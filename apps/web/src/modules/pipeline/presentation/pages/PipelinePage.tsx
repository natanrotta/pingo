import { useEffect, useState } from "react";
import { Button, Flex } from "@chakra-ui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { queryKeys } from "@/core/query/queryKeys";
import type {
  Pipeline,
  PipelineGroup,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { GroupModal } from "@/modules/pipeline/presentation/components/GroupModal";
import { OriginModal } from "@/modules/pipeline/presentation/components/OriginModal";
import { OriginSwitcher } from "@/modules/pipeline/presentation/components/OriginSwitcher";
import { DealsBoard } from "@/modules/pipeline/presentation/components/DealsBoard";
import { PipelineBoardSkeleton } from "@/modules/pipeline/presentation/components/PipelineBoard";
import { StagesEditorModal } from "@/modules/pipeline/presentation/components/StagesEditorModal";
import {
  useDeletePipeline,
  useDeletePipelineGroup,
  usePipelineDetail,
  usePipelineGroups,
} from "@/modules/pipeline/presentation/hooks/usePipeline";
import {
  readLastPipelineId,
  rememberPipelineId,
} from "@/modules/pipeline/presentation/utils/lastPipeline";
import { pickOrigin } from "@/modules/pipeline/presentation/utils/originSelection";
import { pipelinePath } from "@/modules/pipeline/presentation/utils/pipelinePath";
import { FiColumns, FiEdit2, FiKanban, FiPlus, FiTrash2 } from "@/shared/components/icons";
import { ActionMenu } from "@/shared/components/ui/ActionMenu";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import { useNotify } from "@/shared/hooks/useNotify";

/** What a modal shows; every opening has its own number, so the form starts
 *  again from that data. */
type Opening =
  | { kind: "group"; group: PipelineGroup | null }
  | { kind: "origin"; origin: Pipeline | null; groupId?: string }
  | { kind: "stages" };
type Opened = Opening & { opening: number };

type PendingDelete =
  | { kind: "group"; group: PipelineGroup }
  | { kind: "origin"; origin: Pipeline };

const isPipelineMissing = (error: unknown): boolean =>
  error instanceof AppError && error.code === ErrorCodes.PIPELINE_NOT_FOUND;

/** The board of one origin, chosen in the selector of the header. With no
 *  origin in the address, the one opened last (or the first) opens. */
export function PipelinePage() {
  const { t } = useTranslation("pipeline");
  const { showSuccess } = useNotify();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pipelineId } = useParams<{ pipelineId?: string }>();
  const groupsQuery = usePipelineGroups();
  const detailQuery = usePipelineDetail(pipelineId);
  const deleteGroup = useDeletePipelineGroup();
  const deletePipeline = useDeletePipeline();
  const [opened, setOpened] = useState<Opened | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);

  const groups = groupsQuery.data;
  const detail = detailQuery.data;

  // `/pipeline` opens an origin as soon as the groups are known. It waits
  // for a read in flight: an origin just deleted may still be in the cache.
  useEffect(() => {
    if (pipelineId || !groups || groupsQuery.isFetching) return;
    const id = pickOrigin(groups, readLastPipelineId());
    if (id) navigate(pipelinePath(id), { replace: true });
  }, [pipelineId, groups, groupsQuery.isFetching, navigate]);

  useEffect(() => {
    if (detail) rememberPipelineId(detail.pipeline.id);
  }, [detail]);

  // An origin that is gone (deleted elsewhere, an old link): another opens.
  useEffect(() => {
    if (!pipelineId || !isPipelineMissing(detailQuery.error)) return;
    rememberPipelineId(null);
    void queryClient.invalidateQueries({ queryKey: queryKeys.pipeline.groups() });
    navigate(pipelinePath(), { replace: true });
  }, [pipelineId, detailQuery.error, queryClient, navigate]);

  const open = (next: Opening) =>
    setOpened((previous) => ({ ...next, opening: (previous?.opening ?? 0) + 1 }));

  const confirmDelete = () => {
    if (!pendingDelete) return;
    if (pendingDelete.kind === "group") {
      deleteGroup.mutate(pendingDelete.group.id, {
        onSuccess: () => showSuccess(t("deleteGroup.done")),
        // The hook says why in a toast; the dialog never stays over a group
        // that may be gone already.
        onSettled: () => setPendingDelete(null),
      });
      return;
    }
    const { origin } = pendingDelete;
    deletePipeline.mutate(origin.id, {
      onSuccess: () => {
        showSuccess(t("deleteOrigin.done"));
        if (origin.id === pipelineId) {
          rememberPipelineId(null);
          navigate(pipelinePath(), { replace: true });
        }
      },
      onSettled: () => setPendingDelete(null),
    });
  };

  const hasOrigins = groups?.some((group) => group.pipelines.length > 0) ?? false;

  const renderBody = () => {
    if (groupsQuery.isError) {
      return (
        <EmptyState
          icon={FiKanban}
          title={t("error.title")}
          description={t("error.description")}
          actionLabel={t("error.retry")}
          onAction={() => void groupsQuery.refetch()}
          size="sm"
        />
      );
    }
    if (groups && !hasOrigins) {
      return (
        <EmptyState
          icon={FiKanban}
          title={t("empty.title")}
          description={t("empty.description")}
          actionLabel={t("empty.action")}
          onAction={() => open({ kind: "origin", origin: null })}
          size="md"
        />
      );
    }
    if (detailQuery.isError && !isPipelineMissing(detailQuery.error)) {
      return (
        <EmptyState
          icon={FiKanban}
          title={t("error.title")}
          description={t("error.description")}
          actionLabel={t("error.retry")}
          onAction={() => void detailQuery.refetch()}
          size="sm"
        />
      );
    }
    if (!detail) return <PipelineBoardSkeleton />;
    return <DealsBoard key={detail.pipeline.id} detail={detail} />;
  };

  return (
    <>
      <PageHeader
        icon={FiKanban}
        accent="purple"
        title={detail?.pipeline.name ?? t("title")}
        description={detail ? `${detail.group.emoji} ${detail.group.name}` : t("description")}
        actions={
          <Flex gap="2" align="center" wrap="wrap">
            {groups && groups.length > 0 ? (
              <OriginSwitcher
                groups={groups}
                currentId={pipelineId}
                onSelect={(id) => navigate(pipelinePath(id))}
                onCreateGroup={() => open({ kind: "group", group: null })}
                onEditGroup={(group) => open({ kind: "group", group })}
                onDeleteGroup={(group) => setPendingDelete({ kind: "group", group })}
                onCreateOrigin={(groupId) => open({ kind: "origin", origin: null, groupId })}
              />
            ) : null}
            {detail ? (
              <ActionMenu
                triggerLabel={t("originActions", { name: detail.pipeline.name })}
                items={[
                  {
                    label: t("editOrigin"),
                    icon: FiEdit2,
                    onClick: () => open({ kind: "origin", origin: detail.pipeline }),
                  },
                  {
                    label: t("deleteOrigin.action"),
                    icon: FiTrash2,
                    isDanger: true,
                    onClick: () => setPendingDelete({ kind: "origin", origin: detail.pipeline }),
                  },
                ]}
              />
            ) : null}
            {detail ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => open({ kind: "stages" })}
                data-cy="pipeline-edit-stages"
              >
                <FiColumns aria-hidden />
                {t("stages.open")}
              </Button>
            ) : null}
            {hasOrigins ? (
              <Button
                size="sm"
                onClick={() => open({ kind: "origin", origin: null, groupId: detail?.group.id })}
                data-cy="pipeline-new-origin"
              >
                <FiPlus aria-hidden />
                {t("newOrigin")}
              </Button>
            ) : null}
          </Flex>
        }
      />
      {renderBody()}
      {opened?.kind === "group" ? (
        <GroupModal
          key={opened.opening}
          isOpen
          onClose={() => setOpened(null)}
          group={opened.group}
        />
      ) : null}
      {opened?.kind === "origin" ? (
        <OriginModal
          key={opened.opening}
          isOpen
          onClose={() => setOpened(null)}
          groups={groups ?? []}
          origin={opened.origin}
          initialGroupId={opened.groupId}
          onCreated={(id) => navigate(pipelinePath(id))}
        />
      ) : null}
      {opened?.kind === "stages" && detail ? (
        <StagesEditorModal
          key={opened.opening}
          isOpen
          onClose={() => setOpened(null)}
          detail={detail}
        />
      ) : null}
      <ConfirmDialog
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
        isLoading={deleteGroup.isPending || deletePipeline.isPending}
        title={
          pendingDelete?.kind === "group"
            ? t("deleteGroup.title", { name: pendingDelete.group.name })
            : t("deleteOrigin.title", { name: pendingDelete?.origin.name ?? "" })
        }
        description={
          pendingDelete?.kind === "group"
            ? t("deleteGroup.description")
            : t("deleteOrigin.description")
        }
        confirmLabel={t(pendingDelete?.kind === "group" ? "deleteGroup.confirm" : "deleteOrigin.confirm")}
      />
    </>
  );
}
