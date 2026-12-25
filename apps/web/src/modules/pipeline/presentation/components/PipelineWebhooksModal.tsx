import { useCallback, useId, useMemo, useState } from "react";
import { Button, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { PIPELINE_WEBHOOK_LIMITS } from "@pingo/shared-types";
import type { TagWithCount } from "@/modules/contacts";
import { useCustomFieldTemplates } from "@/modules/custom-fields";
import type {
  PipelineDetail,
  PipelineGroupWithPipelines,
  PipelineWebhook,
  PipelineWebhookTestResult,
} from "@/modules/pipeline/domain/entities/Pipeline";
import {
  useCreatePipelineWebhook,
  useDeletePipelineWebhook,
  usePipelineWebhooks,
  useSetPipelineWebhookActive,
  useTestPipelineWebhook,
  useUpdatePipelineWebhook,
} from "@/modules/pipeline/application/query/usePipelineWebhooks";
import {
  newWebhookDraft,
  samplePayload,
  type WebhookDraft,
  webhookDraftOf,
  webhookSaveInput,
} from "@/modules/pipeline/presentation/utils/pipelineWebhooks";
import {
  FiEdit2,
  FiPlus,
  FiSend,
  FiTrash2,
  FiWebhook,
  FiX,
} from "@/shared/components/icons";
import { EntityCardSkeleton } from "@/shared/components/skeletons/EntityCardSkeleton";
import { AppModal } from "@/shared/components/ui/AppModal";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { EmptyState } from "@/shared/components/ui/EmptyState";
import { PageIconTile } from "@/shared/components/ui/PageIconTile";
import { useNotify } from "@/shared/hooks/useNotify";
import { WebhookDetail } from "./WebhookDetail";
import { WebhookForm } from "./WebhookForm";
import { WebhookList } from "./WebhookList";

/** What the modal shows: the list, one webhook, or its form (`id` null: a
 *  new one). Every form opening has its own number, so it starts again. */
type View =
  | { kind: "list" }
  | { kind: "detail"; id: string }
  | { kind: "form"; id: string | null; opening: number };

interface PipelineWebhooksModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The origin on the board. Mount one modal per opening (`key`). */
  detail: PipelineDetail;
  /** Every origin, by group: a webhook can be moved to another. */
  groups: PipelineGroupWithPipelines[];
  tags: TagWithCount[];
  /** Whether this person chooses who gets the leads (an ADMIN). */
  canAssign: boolean;
}

/** The origin's inbound webhooks, in one modal of one size: the list, a
 *  webhook (its URL, an example and a simulated test) and the form. */
export function PipelineWebhooksModal({
  isOpen,
  onClose,
  detail,
  groups,
  tags,
  canAssign,
}: PipelineWebhooksModalProps) {
  const { t } = useTranslation("pipeline");
  const { showSuccess, showError } = useNotify();
  const formId = useId();
  const pipelineId = detail.pipeline.id;
  const query = usePipelineWebhooks(pipelineId);
  // A model made in another tab is offered when the user comes back.
  const customTemplates = useCustomFieldTemplates({ isFresh: true });
  const create = useCreatePipelineWebhook(pipelineId);
  const update = useUpdatePipelineWebhook(pipelineId);
  const setActive = useSetPipelineWebhookActive(pipelineId);
  const remove = useDeletePipelineWebhook(pipelineId);
  const test = useTestPipelineWebhook();
  const [view, setView] = useState<View>({ kind: "list" });
  const [pendingDelete, setPendingDelete] = useState<PipelineWebhook | null>(
    null,
  );
  const [tested, setTested] = useState<{
    id: string;
    result: PipelineWebhookTestResult;
  } | null>(null);
  // "há 42 min" is counted from when the modal opened.
  const [now] = useState(() => Date.now());
  const tagsById = useMemo(
    () => new Map(tags.map((tag) => [tag.id, tag])),
    [tags],
  );

  const webhooks = query.data;
  const current =
    view.kind === "list"
      ? undefined
      : webhooks?.find((webhook) => webhook.id === view.id);
  // A webhook gone (deleted, moved) leaves its view for the list.
  const shown: View =
    view.kind !== "list" && view.id !== null && webhooks && !current
      ? { kind: "list" }
      : view;

  const toggle = useCallback(
    (webhook: PipelineWebhook, isActive: boolean) =>
      setActive.mutate(
        { id: webhook.id, isActive },
        {
          onSuccess: () =>
            showSuccess(
              t(isActive ? "webhooks.activated" : "webhooks.pausedDone"),
            ),
        },
      ),
    [setActive, showSuccess, t],
  );
  const openDetail = useCallback(
    (id: string) => setView({ kind: "detail", id }),
    [],
  );
  const openForm = (id: string | null) =>
    setView((previous) => ({
      kind: "form",
      id,
      opening: (previous.kind === "form" ? previous.opening : 0) + 1,
    }));

  const save = (draft: WebhookDraft, stageId: string | null) => {
    if (shown.kind !== "form") return;
    const editingId = shown.id;
    const onError = (error: unknown) => showError(error);
    if (editingId === null) {
      create.mutate(webhookSaveInput(draft, stageId), {
        onSuccess: (webhook) => {
          showSuccess(t("webhooks.form.created"));
          setView({ kind: "detail", id: webhook.id });
        },
        onError,
      });
      return;
    }
    update.mutate(
      { id: editingId, input: webhookSaveInput(draft, stageId, pipelineId) },
      {
        onSuccess: (webhook) => {
          if (webhook.pipelineId === pipelineId) {
            showSuccess(t("webhooks.form.saved"));
            setView({ kind: "detail", id: webhook.id });
            return;
          }
          const group = groups.find((item) =>
            item.pipelines.some(({ id }) => id === webhook.pipelineId),
          );
          const origin = group?.pipelines.find(
            ({ id }) => id === webhook.pipelineId,
          );
          showSuccess(
            t("webhooks.form.moved", {
              place: [group?.name, origin?.name].filter(Boolean).join(" › "),
            }),
          );
          setView({ kind: "list" });
        },
        onError,
      },
    );
  };

  const runTest = () => {
    if (!current) return;
    const id = current.id;
    test.mutate(
      { id, payload: samplePayload(current.fields, customTemplates.data) },
      { onSuccess: (result) => setTested({ id, result }) },
    );
  };

  const confirmDelete = () => {
    if (!pendingDelete) return;
    remove.mutate(pendingDelete.id, {
      onSuccess: () => {
        showSuccess(t("webhooks.delete.done"));
        setView({ kind: "list" });
      },
      onSettled: () => setPendingDelete(null),
    });
  };

  const renderBody = () => {
    if (query.isError) {
      return (
        <EmptyState
          icon={FiWebhook}
          title={t("error.title")}
          description={t("error.description")}
          actionLabel={t("error.retry")}
          onAction={() => void query.refetch()}
          size="sm"
        />
      );
    }
    if (!webhooks) {
      return (
        <Stack gap="3">
          <EntityCardSkeleton />
          <EntityCardSkeleton />
        </Stack>
      );
    }
    if (shown.kind === "form") {
      return (
        <WebhookForm
          key={shown.opening}
          formId={formId}
          isEditing={shown.id !== null}
          initial={
            current
              ? webhookDraftOf(current)
              : newWebhookDraft(pipelineId, detail.stages)
          }
          detail={detail}
          groups={groups}
          tags={tags}
          templates={{
            list: customTemplates.data,
            isError: customTemplates.isError,
            onRetry: () => void customTemplates.refetch(),
          }}
          onSubmit={save}
        />
      );
    }
    if (shown.kind === "detail" && current) {
      return (
        <WebhookDetail
          webhook={current}
          detail={detail}
          tags={tagsById}
          templates={customTemplates.data}
          now={now}
          onBack={() => setView({ kind: "list" })}
          onToggle={toggle}
          canAssign={canAssign}
          testResult={tested?.id === current.id ? tested.result : null}
          onDismissTest={() => setTested(null)}
        />
      );
    }
    return (
      <WebhookList
        webhooks={webhooks}
        stages={detail.stages}
        tags={tagsById}
        now={now}
        onOpen={openDetail}
        onToggle={toggle}
      />
    );
  };

  const isFull = (webhooks?.length ?? 0) >= PIPELINE_WEBHOOK_LIMITS.perPipeline;
  const footer = (() => {
    if (shown.kind === "form") {
      return {
        cancelActionLabel: t("webhooks.form.cancel"),
        cancelActionIcon: <FiX aria-hidden />,
        onCancelAction: () =>
          setView(
            shown.id ? { kind: "detail", id: shown.id } : { kind: "list" },
          ),
        primaryActionLabel: t("webhooks.form.save"),
        primaryActionFormId: formId,
        isPrimaryLoading: create.isPending || update.isPending,
      };
    }
    if (shown.kind === "detail" && current) {
      return {
        footerLeft: (
          <Button
            size="sm"
            variant="outline"
            color="status.error.fg"
            borderColor="status.error.border"
            _hover={{ bg: "status.error.bg" }}
            onClick={() => setPendingDelete(current)}
            data-cy="pipeline-webhook-delete"
          >
            <FiTrash2 aria-hidden />
            {t("webhooks.detail.delete")}
          </Button>
        ),
        cancelActionLabel: t("webhooks.detail.edit"),
        cancelActionIcon: <FiEdit2 aria-hidden />,
        onCancelAction: () => openForm(current.id),
        primaryActionLabel: t("webhooks.detail.test"),
        primaryActionIcon: <FiSend aria-hidden />,
        onPrimaryAction: runTest,
        isPrimaryLoading: test.isPending,
      };
    }
    return {
      footerLeft:
        webhooks && webhooks.length > 0 ? (
          <Text fontSize="xs" color="text.muted">
            {isFull
              ? t("webhooks.limit", {
                  max: PIPELINE_WEBHOOK_LIMITS.perPipeline,
                })
              : t("webhooks.footnote")}
          </Text>
        ) : undefined,
      cancelActionLabel: t("webhooks.close"),
      primaryActionLabel: t("webhooks.new"),
      primaryActionIcon: <FiPlus aria-hidden />,
      onPrimaryAction: () => openForm(null),
      isPrimaryDisabled: !webhooks || isFull,
    };
  })();

  return (
    <>
      <AppModal
        isOpen={isOpen}
        onClose={onClose}
        title={t("webhooks.title")}
        description={t("webhooks.description")}
        titleIcon={<PageIconTile icon={FiWebhook} />}
        size="lg"
        height="min(680px, 90dvh)"
        {...footer}
      >
        {renderBody()}
      </AppModal>
      <ConfirmDialog
        isOpen={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
        isLoading={remove.isPending}
        isDanger
        title={t("webhooks.delete.title", { name: pendingDelete?.name ?? "" })}
        description={t("webhooks.delete.description")}
        confirmLabel={t("webhooks.delete.confirm")}
      />
    </>
  );
}
