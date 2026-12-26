import { useEffect, useState } from "react";
import { Box, Button, Flex, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { ErrorCodes } from "@pingo/shared-types";
import { AppError } from "@/core/errors/AppError";
import { useAuth } from "@/modules/auth";
import { useTags } from "@/modules/contacts";
import type {
  Pipeline,
  PipelineGroup,
} from "@/modules/pipeline/domain/entities/Pipeline";
import { DealCreateModal } from "@/modules/pipeline/presentation/components/DealCreateModal";
import { GroupModal } from "@/modules/pipeline/presentation/components/GroupModal";
import { ImportContactsModal } from "@/modules/pipeline/presentation/components/ImportContactsModal";
import { OriginModal } from "@/modules/pipeline/presentation/components/OriginModal";
import { OriginSwitcher } from "@/modules/pipeline/presentation/components/OriginSwitcher";
import { DealsBoard } from "@/modules/pipeline/presentation/components/DealsBoard";
import { PipelineBoardSkeleton } from "@/modules/pipeline/presentation/components/PipelineBoard";
import { PipelineWebhooksModal } from "@/modules/pipeline/presentation/components/PipelineWebhooksModal";
import { StalledDealsModal } from "@/modules/pipeline/presentation/components/StalledDealsModal";
import { StagesEditorModal } from "@/modules/pipeline/presentation/components/StagesEditorModal";
import {
  useDeletePipeline,
  useDeletePipelineGroup,
  usePipelineDetail,
  useInvalidatePipelineGroups,
  usePipelineGroups,
} from "@/modules/pipeline/application/query/usePipeline";
import {
  readLastPipelineId,
  rememberPipelineId,
} from "@/modules/pipeline/presentation/utils/lastPipeline";
import { pickOrigin } from "@/modules/pipeline/presentation/utils/originSelection";
import { pipelinePath } from "@/modules/pipeline/presentation/utils/pipelinePath";
import { FiKanban, FiPlus, FiUsers } from "@/shared/components/icons";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { PageHeader } from "@/shared/components/ui/PageHeader";
import {
  PAGE_GUTTER_TOP,
  PAGE_GUTTER_TOP_BLEED,
  PAGE_GUTTER_X,
  PAGE_GUTTER_X_BLEED,
} from "@/shared/constants/layout";
import { useNotify } from "@/shared/hooks/useNotify";

/** What a modal shows; every opening has its own number, so the form starts
 *  again from that data. */
type Opening =
  | { kind: "group"; group: PipelineGroup | null }
  | { kind: "origin"; origin: Pipeline | null; groupId?: string }
  | { kind: "stages" }
  | { kind: "webhooks" }
  | { kind: "stalled" }
  | { kind: "deal"; stageId?: string }
  | { kind: "import" };
type Opened = Opening & { opening: number };

type PendingDelete =
  | { kind: "group"; group: PipelineGroup }
  | { kind: "origin"; origin: Pipeline };

const isPipelineMissing = (error: unknown): boolean =>
  error instanceof AppError && error.code === ErrorCodes.PIPELINE_NOT_FOUND;

/** The board of one origin, chosen in the selector of the header
 *  ("Pipeline / group › origin"), with the import and a new deal beside it;
 *  the stages and the webhooks open from the gear of the board's toolbar. With no origin in the address, the one opened last (or the
 *  first) opens. */
export function PipelinePage() {
  const { t } = useTranslation("pipeline");
  const { showSuccess } = useNotify();
  const isAdmin = useAuth().user?.active?.role === "ADMIN";
  const navigate = useNavigate();
  const invalidateGroups = useInvalidatePipelineGroups();
  const { pipelineId } = useParams<{ pipelineId?: string }>();
  const groupsQuery = usePipelineGroups();
  const tagsQuery = useTags();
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
    void invalidateGroups();
    navigate(pipelinePath(), { replace: true });
  }, [pipelineId, detailQuery.error, invalidateGroups, navigate]);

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
    return (
      <DealsBoard
        key={detail.pipeline.id}
        detail={detail}
        onCreate={(stageId) => open({ kind: "deal", stageId })}
        onEditStages={() => open({ kind: "stages" })}
        onOpenWebhooks={() => open({ kind: "webhooks" })}
        onEditStalled={isAdmin ? () => open({ kind: "stalled" }) : undefined}
      />
    );
  };

  return (
    <>
      <PageHeader
        icon={FiKanban}
        title={t("title")}
        titleAfter={
          groups && groups.length > 0 ? (
            <Flex align="baseline" gap="2.5" minW={0} ms="1">
              <Text as="span" aria-hidden color="text.muted" fontSize="lg" fontWeight="light">
                /
              </Text>
              <OriginSwitcher
                groups={groups}
                currentId={pipelineId}
                onSelect={(id) => navigate(pipelinePath(id))}
                onCreateGroup={() => open({ kind: "group", group: null })}
                onEditGroup={(group) => open({ kind: "group", group })}
                onDeleteGroup={(group) => setPendingDelete({ kind: "group", group })}
                onCreateOrigin={(groupId) =>
                  open({ kind: "origin", origin: null, groupId: groupId ?? detail?.group.id })
                }
                onEditOrigin={(origin) => open({ kind: "origin", origin })}
                onDeleteOrigin={(origin) => setPendingDelete({ kind: "origin", origin })}
              />
            </Flex>
          ) : null
        }
        // Kept while another origin loads, so the header does not jump.
        actions={
          hasOrigins ? (
            <Flex gap="2" align="center" wrap="wrap">
              <Button
                size="sm"
                variant="outline"
                onClick={() => open({ kind: "import" })}
                disabled={!detail}
                data-cy="pipeline-import"
              >
                <FiUsers aria-hidden />
                {t("deals.import.open")}
              </Button>
              <Button
                size="sm"
                onClick={() => open({ kind: "deal" })}
                disabled={!detail}
                data-cy="pipeline-add-deal"
              >
                <FiPlus aria-hidden />
                {t("deals.add")}
              </Button>
            </Flex>
          ) : null
        }
      />
      {/* The board on the canvas gray, from the header's hairline to the
          panel's foot. */}
      <Box
        flex="1"
        display="flex"
        flexDirection="column"
        mx={PAGE_GUTTER_X_BLEED}
        mt={PAGE_GUTTER_TOP_BLEED}
        mb="-6"
        px={PAGE_GUTTER_X}
        pt={PAGE_GUTTER_TOP}
        pb="6"
        bg="bg.canvas"
      >
        {renderBody()}
      </Box>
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
      {opened?.kind === "deal" && detail ? (
        <DealCreateModal
          key={opened.opening}
          isOpen
          onClose={() => setOpened(null)}
          detail={detail}
          groups={groups ?? []}
          initialStageId={opened.stageId}
          tags={tagsQuery.data ?? []}
        />
      ) : null}
      {opened?.kind === "import" && detail ? (
        <ImportContactsModal
          key={opened.opening}
          isOpen
          onClose={() => setOpened(null)}
          detail={detail}
          tags={tagsQuery.data ?? []}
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
      {opened?.kind === "webhooks" && detail ? (
        <PipelineWebhooksModal
          key={opened.opening}
          isOpen
          onClose={() => setOpened(null)}
          detail={detail}
          groups={groups ?? []}
          tags={tagsQuery.data ?? []}
          canAssign={isAdmin}
        />
      ) : null}
      {opened?.kind === "stalled" && detail ? (
        <StalledDealsModal
          key={opened.opening}
          isOpen
          onClose={() => setOpened(null)}
          pipeline={detail.pipeline}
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
