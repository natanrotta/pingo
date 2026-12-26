import { useState } from "react";
import { Button, Icon, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { DEAL_STATUSES, type BulkDealActionDTO } from "@pingo/shared-types";
import {
  MenuRoot,
  MenuContent,
  MenuItem,
  MenuTrigger,
} from "@/components/ui/menu";
import { useTagOptions } from "@/core/access/FeatureContext";
import { BulkActionsBar, TagDot, type TagWithCount } from "@/modules/contacts";
import { useBulkDeals } from "@/modules/pipeline/application/query/usePipelineDeals";
import type {
  PipelineDetail,
  LostReason,
} from "@/modules/pipeline/domain/entities/Pipeline";
import {
  FiArrowRight,
  FiActivity,
  FiChevronDown,
} from "@/shared/components/icons";
import { ConfirmDialog } from "@/shared/components/ui/ConfirmDialog";
import { AppModal } from "@/shared/components/ui/AppModal";
import { LostReasonSelect } from "./LostReasonSelect";

interface Props {
  detail: PipelineDetail;
  tags: TagWithCount[];
  ids: ReadonlySet<string>;
  onDone: (ids: string[]) => void;
  onClear: () => void;
}

export function DealBulkActions({ detail, tags, ids, onDone, onClear }: Props) {
  const { t } = useTranslation("pipeline");
  const canTag = useTagOptions();
  const bulk = useBulkDeals(detail.pipeline.id);
  const [pending, ask] = useState<BulkDealActionDTO | null>(null);
  const [reason, setReason] = useState<LostReason | null>(null);
  const close = () => {
    ask(null);
    setReason(null);
  };
  const run = (input: BulkDealActionDTO) => {
    bulk.mutate(
      { input, ids: [...ids] },
      {
        onSuccess: (_, submitted) => {
          onDone(submitted.ids);
          close();
        },
      },
    );
  };
  const busy = bulk.isPending;
  const count = ids.size;
  const moving = pending?.action === "move";
  return (
    <>
      <BulkActionsBar
        kind="deal"
        ids={ids}
        tags={tags}
        canTag={canTag}
        isBusy={busy}
        onClear={onClear}
        onDone={onDone}
        onDelete={() => ask({ action: "delete" })}
        onAddTag={(tagId) => run({ action: "tag", tagId })}
        onRemoveTag={(tagId) => run({ action: "untag", tagId })}
      >
        <MenuRoot positioning={{ placement: "top-start" }}>
          <MenuTrigger asChild>
            <Button
              size="sm"
              variant="ghost"
              aria-label={t("bulk.move")}
              title={t("bulk.move")}
              disabled={busy}
              data-cy="deals-bulk-move"
            >
              <FiArrowRight />
              <Text as="span" data-caption="">
                {t("bulk.move")}
              </Text>
              <Icon boxSize={3} color="text.muted">
                <FiChevronDown />
              </Icon>
            </Button>
          </MenuTrigger>
          <MenuContent
            maxH="min(360px, var(--available-height))"
            overflowY="auto"
          >
            {detail.stages
              .filter((stage) => stage.kind !== "EXIT")
              .map((stage) => (
                <MenuItem
                  key={stage.id}
                  value={stage.id}
                  onClick={() => ask({ action: "move", stageId: stage.id })}
                >
                  <TagDot color={stage.color} />
                  <Text truncate>{stage.name}</Text>
                </MenuItem>
              ))}
          </MenuContent>
        </MenuRoot>
        <MenuRoot positioning={{ placement: "top-start" }}>
          <MenuTrigger asChild>
            <Button
              size="sm"
              variant="ghost"
              aria-label={t("deals.status.label")}
              title={t("deals.status.label")}
              disabled={busy}
              data-cy="deals-bulk-status"
            >
              <FiActivity />
              <Text as="span" data-caption="">
                {t("deals.status.label")}
              </Text>
              <Icon boxSize={3} color="text.muted">
                <FiChevronDown />
              </Icon>
            </Button>
          </MenuTrigger>
          <MenuContent>
            {DEAL_STATUSES.map((status) => (
              <MenuItem
                key={status}
                value={status}
                onClick={() => ask({ action: "status", status })}
              >
                {t(`deals.status.${status}`)}
              </MenuItem>
            ))}
          </MenuContent>
        </MenuRoot>
      </BulkActionsBar>
      {pending?.action === "delete" ? (
        <ConfirmDialog
          isOpen
          onClose={close}
          isLoading={busy}
          onConfirm={() => run(pending)}
          title={t("bulk.delete", { count })}
          description={t("bulk.removeHint")}
          confirmLabel={t("bulk.confirmDelete")}
        />
      ) : null}
      {pending && (moving || pending.action === "status") ? (
        <AppModal
          isOpen
          onClose={close}
          isLocked={busy}
          size="sm"
          title={t(moving ? "bulk.move" : "bulk.status")}
          primaryActionLabel={t("bulk.apply")}
          isPrimaryLoading={busy}
          onPrimaryAction={() =>
            run(
              pending.action === "status" && pending.status === "LOST" && reason
                ? { ...pending, lostReasonId: reason.id }
                : pending,
            )
          }
        >
          <Text fontSize="sm" mb="3">
            {moving
              ? t("bulk.moveConfirm", {
                  count,
                  stage: detail.stages.find(
                    (stage) => stage.id === pending.stageId,
                  )?.name,
                })
              : t("bulk.statusConfirm", {
                  count,
                  status: t(`deals.status.${pending.status}`),
                })}
          </Text>
          {moving ? (
            <Text fontSize="sm" color="text.muted">
              {t("bulk.reopen")}
            </Text>
          ) : pending.status === "LOST" ? (
            <LostReasonSelect value={reason} onChange={setReason} />
          ) : null}
        </AppModal>
      ) : null}
    </>
  );
}
